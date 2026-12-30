import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { describe, expect, it, vi } from 'vitest'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { attachmentGapWaitMs } from '../../supabase/functions/_shared/club-smtp-pace'

const compile = (file: string) => ts.transpileModule(readFileSync(file, 'utf8').replace(/^import .*$/gm, ''), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText

function pdfBuilder(fetcher: typeof fetch) {
  const exports: any = {}
  // pdf-lib uses instanceof Array, so execute in the same realm as the library.
  new Function('exports', 'PDFDocument', 'StandardFonts', 'rgb', 'fetch', 'AbortSignal',
    compile('supabase/functions/send-renewal-invoices/invoice-pdf.ts'),
  )(exports, PDFDocument, StandardFonts, rgb, fetcher, { timeout: () => undefined })
  return exports.createInvoicePdfBuilder() as (data: any) => Promise<Uint8Array>
}
const invoice = (memberName = 'Fictional Member', logoUrl = 'https://example.test/logo.png') => ({
  clubName: 'Test Squash Club', memberName, logoUrl, issueDate: '1 January 2027',
  dueDate: '31 January 2027', description: 'Membership 2027', amount: 1250, invoiceNumber: 'TEST-1',
})

describe('request-local invoice PDF templates', () => {
  it('fetches and decodes a PNG once for five independently loadable invoices', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64')
    const fetcher = vi.fn(async () => new Response(png))
    const embed = vi.spyOn(PDFDocument.prototype, 'embedPng')
    try {
      const build = pdfBuilder(fetcher)
      const outputs = []
      for (let i = 0; i < 5; i++) outputs.push(await build(invoice(`Member ${i}`)))
      expect(fetcher).toHaveBeenCalledTimes(1)
      expect(embed).toHaveBeenCalledTimes(1)
      for (const bytes of outputs) {
        const pdf = await PDFDocument.load(bytes)
        expect(pdf.getPages()).toHaveLength(1)
        expect(pdf.getPages()[0].node.Resources()?.get(pdf.context.obj('XObject'))).toBeTruthy()
      }
      expect(Buffer.compare(Buffer.from(outputs[0]), Buffer.from(outputs[1]))).not.toBe(0)
      await build(invoice('Other club', 'https://example.test/other.png'))
      expect(fetcher).toHaveBeenCalledTimes(2)
      await pdfBuilder(fetcher)(invoice())
      expect(fetcher).toHaveBeenCalledTimes(3) // a new request never inherits the cache
    } finally { embed.mockRestore() }
  })
  it('keeps a failed optional logo from being fetched repeatedly', async () => {
    const fetcher = vi.fn(async () => new Response('', { status: 404 }))
    const build = pdfBuilder(fetcher)
    expect((await PDFDocument.load(await build(invoice()))).getPages()).toHaveLength(1)
    await build(invoice('Another Member'))
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})

function worker({ count = 182, failPdf = false, deferred = false, continued = 0, explicit = false, mailboxFull = false } = {}) {
  let handler!: (req: Request) => Promise<Response>
  let now = Date.parse('2026-12-19T09:00:00Z')
  class Clock extends Date { constructor(...args: any[]) { super(args.length ? args[0] : now) } static now() { return now } }
  const pdf = vi.fn(async () => { if (failPdf) throw new Error('PDF failed'); return new Uint8Array([1]) })
  const sends = vi.fn(async () => deferred ? { ok: false, deferred: true } : { ok: true })
  const updates: any[] = []
  const rows = Array.from({ length: count }, (_, i) => ({
    id: `invoice-${i}`, amount: 100, fee_type: 'club', invoice_number: `TEST-${i}`,
    club_members: { id: `member-${i}`, club_id: 'club', email: 'fictional@example.test',
      clubs: { name: 'Test Club', payment_gateways: [] } },
  }))
  const db = {
    rpc: vi.fn(async () => ({ error: null })),
    from(table: string) {
      let change: any = null
      const q: any = {
        select: () => q, eq: () => q, order: () => q, limit: () => q, in: () => q, lte: () => q, or: () => q,
        update: (value: any) => { change = value; return q },
        maybeSingle: async () => ({ data: mailboxFull && table === 'club_secrets' ? { smtp_host: 'smtp.gmail.com', smtp_hourly_limit: null } : {} }),
        then: (resolve: any) => { if (change) updates.push(change); return Promise.resolve({ data: table === 'club_member_fee_payments' ? rows : [], error: null }).then(resolve) },
      }
      return q
    },
  }
  const next = vi.fn(async () => new Response('{}'))
  vm.runInNewContext(compile('supabase/functions/send-renewal-invoices/index.ts'), {
    exports: {}, Deno: { serve: (fn: any) => { handler = fn }, env: { get: () => 'https://example.test' } },
    createClient: () => db, createInvoicePdfBuilder: () => pdf, sendAppEmail: sends,
    corsHeaders: {}, authenticateCronRequest: () => null, financialCaller: async () => null,
    assertFinanceAdministrator: async () => {}, earlyBonusNote: () => null, recurringOffer: () => null,
    payNowGateway: () => null, renewalInvoiceDate: () => '2027-01-01', longDate: (s: string) => s,
    attachmentGapWaitMs, clubSmtpHasRoom: () => !mailboxFull, clubSmtpSentLastHour: async () => 20, Date: Clock, Response, Uint8Array, console: { error: () => {} },
    setTimeout: (fn: () => void, ms: number) => { now += ms; fn() }, fetch: next,
    EdgeRuntime: { waitUntil: () => {} },
  })
  const run = async () => {
    const response = await handler(new Request('https://example.test', {
      method: 'POST', body: JSON.stringify(explicit ? { ids: rows.map(r => r.id) } : { continued }),
    }))
    return response.json()
  }
  return { run, pdf, sends, updates, next, db }
}

describe('renewal invoice worker resource bound', () => {
  it('stops after five PDFs even well inside the wall-clock budget and continues the rest', async () => {
    const h = worker()
    expect(await h.run()).toMatchObject({ checked: 182, sent: 5, remaining: 177 })
    expect(h.pdf).toHaveBeenCalledTimes(5)
    expect(h.next).toHaveBeenCalledTimes(1)
    expect(h.sends.mock.calls.map(([args]: any) => args.idempotencyKey)).toEqual(
      Array.from({ length: 5 }, (_, i) => `renewal-invoice-invoice-${i}`),
    )
    expect(h.db.rpc).toHaveBeenCalledTimes(5)
  })
  it('counts failed PDF attempts towards the CPU bound too', async () => {
    const h = worker({ failPdf: true })
    expect(await h.run()).toMatchObject({ remaining: 177 })
    expect(h.pdf).toHaveBeenCalledTimes(5)
  })
  it('leaves quota-deferred invoices pending and does not self-loop without progress', async () => {
    const h = worker({ deferred: true })
    expect(await h.run()).toMatchObject({ sent: 0, waiting: 182, remaining: 0 })
    expect(h.pdf).toHaveBeenCalledTimes(1)
    expect(h.updates).toEqual([])
    expect(h.next).not.toHaveBeenCalled()
  })
  it('makes no PDF and attempts no send while the club mailbox has used its hour', async () => {
    const h = worker({ mailboxFull: true })
    expect(await h.run()).toMatchObject({ sent: 0, waiting: 182, remaining: 0 })
    expect(h.pdf).not.toHaveBeenCalled()
    expect(h.sends).not.toHaveBeenCalled()
    expect(h.updates).toEqual([])
    expect(h.next).not.toHaveBeenCalled()
  })
  it('keeps the existing continuation ceiling', async () => {
    const h = worker({ continued: 60 })
    expect(await h.run()).toMatchObject({ sent: 5, remaining: 177 })
    expect(h.next).not.toHaveBeenCalled()
  })
  it('processes a full existing five-invoice administrator group without a background send', async () => {
    const h = worker({ explicit: true, count: 5 })
    expect(await h.run()).toMatchObject({ sent: 5, remaining: 0 })
    expect(h.next).not.toHaveBeenCalled()
  })
})
