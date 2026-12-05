import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import postgres from 'postgres';

const port = process.env.BAR_CORRECTION_TEST_PORT;
const suite = port ? describe : describe.skip;
const club = '11111111-1111-4111-8111-111111111111';
const tab = '22222222-2222-4222-8222-222222222222';
const member = '33333333-3333-4333-8333-333333333333';
const actor = '44444444-4444-4444-8444-444444444444';
const item = '55555555-5555-4555-8555-555555555555';
const at = '2026-12-03T18:00:00Z';

suite('bar payment correction server authority', () => {
  const sql = postgres({ host: '127.0.0.1', port: Number(port), database: 'postgres', username: 'lovable', max: 1 });
  beforeAll(async () => {
    await sql.unsafe(readFileSync('scripts/tests/bar-payment-correction-bootstrap.sql', 'utf8'));
    await sql.unsafe(readFileSync('drizzle/migrations/0597_bar_terminal_to_member_correction.sql', 'utf8'));
    await sql.unsafe(readFileSync('drizzle/migrations/0602_bar_terminal_to_member_correction_with_tip.sql', 'utf8'));
    await sql.unsafe(readFileSync('drizzle/migrations/0603_bar_terminal_correction_card_lines.sql', 'utf8'));
  });
  beforeEach(async () => {
    await sql.unsafe('TRUNCATE clubs,club_members,bar_items,club_bar_settings,bar_guest_tabs,bar_visitor_sales,bar_tips,club_journal_entries,bar_cash_ups,audit_events,bar_tab_payment_events');
    await sql`SELECT set_config('test.user',${actor},false),set_config('test.permission','bar.cashup',false)`;
    await sql`INSERT INTO clubs(id) VALUES(${club})`;
    await sql`INSERT INTO club_members(id,club_id,name) VALUES(${member},${club},'Test member')`;
    await sql`INSERT INTO bar_items(id) VALUES(${item})`;
    await sql`INSERT INTO club_bar_settings(club_id) VALUES(${club})`;
    await sql`INSERT INTO bar_guest_tabs(id,club_id,club_member_id,status,settled_method,opened_at,closed_at) VALUES(${tab},${club},${member},'settled','terminal',${at},${at})`;
    await sql`INSERT INTO bar_visitor_sales(id,club_id,guest_tab_id,bar_item_id,total,payment_status,payment_method,created_at) VALUES(gen_random_uuid(),${club},${tab},${item},100,'paid','card',${at})`;
    await sql`INSERT INTO club_journal_entries(club_id,journal_ref,account,debit,credit) SELECT ${club},md5(${club}||':tab:'||${tab}||':card:'||created_at::text)::uuid,'bank_current',100,0 FROM bar_visitor_sales`;
    await sql`INSERT INTO club_journal_entries(club_id,journal_ref,account,debit,credit) SELECT ${club},journal_ref,'bar_income',0,100 FROM club_journal_entries`;
    await sql`INSERT INTO club_journal_entries(club_id,journal_ref,account,debit,credit) SELECT ${club},journal_ref,'gateway_fees',3,0 FROM club_journal_entries WHERE account='bar_income'`;
    await sql`INSERT INTO club_journal_entries(club_id,journal_ref,account,debit,credit) SELECT ${club},journal_ref,'bank_current',0,3 FROM club_journal_entries WHERE account='gateway_fees'`;
    await sql`INSERT INTO bar_cash_ups(id,club_id,period_start,period_end,totals,counted_cash,card_counted,card_expected) VALUES(gen_random_uuid(),${club},'2026-12-03T00:00Z','2026-12-04T00:00Z','{"methods":{"card_bar":{"sales":100,"count":1},"member_account":{"sales":0,"count":0}}}',17,100,100)`;
  });
  afterAll(async () => { await sql.end(); });
  const preview = async () => (await sql`SELECT bar_payment_correction_preview(${club},${tab}) p`)[0].p;
  const save = async (expected: string, reason = 'Card button selected by mistake') => sql`SELECT bar_correct_terminal_to_member(${club},${tab},${reason},${expected})`;
  it('bar manager corrects R100 to the linked member and reverses R3 fees without changing income or stock', async () => {
    const p = await preview();
    expect(p).toMatchObject({ amount: 100, card_fee_reversed: 3, projected_owing: 100 });
    await save(p.expected);
    expect((await sql`SELECT settled_method FROM bar_guest_tabs`)[0].settled_method).toBe('member_account');
    expect((await sql`SELECT sum(debit-credit)::float amount FROM club_journal_entries WHERE account='debtors' AND club_member_id=${member}`)[0].amount).toBe(100);
    expect((await sql`SELECT sum(debit-credit)::float amount FROM club_journal_entries WHERE account='gateway_fees'`)[0].amount).toBe(0);
    expect((await sql`SELECT sum(credit-debit)::float amount FROM club_journal_entries WHERE account='bar_income'`)[0].amount).toBe(100);
    expect((await sql`SELECT stock_units::float stock FROM bar_items`)[0].stock).toBe(50);
    expect((await sql`SELECT total::float total,payment_method,created_at::text FROM bar_visitor_sales`)[0]).toMatchObject({ total: 100, payment_method: 'tab' });
    expect((await sql`SELECT sum(debit-credit)::float net FROM club_journal_entries`)[0].net).toBe(0);
    expect((await sql`SELECT actor_user_id FROM audit_events WHERE action='terminal_to_member_correction'`)[0].actor_user_id).toBe(actor);
  });
  it('treasurer with finance transaction authority can correct', async () => {
    await sql`SELECT set_config('test.permission','finance.enter',false)`;
    await save((await preview()).expected);
    expect((await sql`SELECT count(*)::int n FROM bar_tab_payment_events`)[0].n).toBe(1);
  });
  it('cash-up moves R100 from card to member account while keeping R17 counted cash and R100 counted card', async () => {
    await save((await preview()).expected);
    expect((await sql`SELECT card_expected::float expected,counted_cash::float cash,card_counted::float card,(totals#>>'{methods,member_account,sales}')::float member FROM bar_cash_ups`)[0]).toEqual({ expected: 0, cash: 17, card: 100, member: 100 });
  });
  it('retry cannot charge the member twice', async () => {
    const p = await preview(); await save(p.expected); await save(p.expected);
    expect((await sql`SELECT sum(debit)::float amount FROM club_journal_entries WHERE account='debtors'`)[0].amount).toBe(100);
    expect((await sql`SELECT count(*)::int n FROM bar_tab_payment_events`)[0].n).toBe(1);
  });
  it('refuses stale account previews', async () => {
    const p = await preview();
    await sql`INSERT INTO club_journal_entries(club_id,account,debit,credit,club_member_id) VALUES(${club},'debtors',1,0,${member})`;
    await expect(save(p.expected)).rejects.toThrow('changed');
  });
  it('requires a reason', async () => { await expect(save((await preview()).expected,' ')).rejects.toThrow('reason'); });
  it.each(['bar.stock','finance.view','chairman',''])('denies %s authority', async permission => {
    await sql`SELECT set_config('test.permission',${permission},false)`;
    await expect(preview()).rejects.toThrow('permission');
    await expect(save('a'.repeat(32))).rejects.toThrow('permission');
  });
  it('denies a different club', async () => { await expect(sql`SELECT bar_payment_correction_preview('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',${tab})`).rejects.toThrow('permission'); });
  it('denies guests and anonymous requests', async () => {
    await sql`SELECT set_config('test.user','',false)`;
    await expect(preview()).rejects.toThrow('permission');
    expect((await sql`SELECT has_function_privilege('anon','bar_correct_terminal_to_member(uuid,uuid,text,text)','EXECUTE') allowed`)[0].allowed).toBe(false);
  });
  it('refuses a card-machine tab holding an online card line or a cash line', async () => {
    await sql`UPDATE bar_visitor_sales SET payment_reference='online-ref-1'`;
    await expect(preview()).rejects.toThrow('other or unfinished');
    await sql`UPDATE bar_visitor_sales SET payment_reference=NULL,payment_method='cash'`;
    await expect(preview()).rejects.toThrow('other or unfinished');
  });
  it('refuses online payments', async () => { await sql`UPDATE bar_guest_tabs SET settled_method='online'`; await expect(preview()).rejects.toThrow('card-machine'); });
  const tipId = '66666666-6666-4666-8666-666666666666';
  const addTip = async (status = 'earned', method = 'terminal') => {
    await sql`INSERT INTO bar_tips(id,tab_id,status,club_id,amount,method,staff_name) VALUES(${tipId},${tab},${status},${club},20,${method},'Zaine')`;
    await sql`INSERT INTO club_journal_entries(club_id,journal_ref,account,debit,credit) VALUES(${club},${tipId},'bank_current',20,0),(${club},${tipId},'bar_income',0,20)`;
    await sql`UPDATE bar_cash_ups SET totals=jsonb_set(jsonb_set(totals,'{methods,card_bar,tips}','20'),'{methods,member_account,tips}','0'),card_counted=120`;
  };
  it('moves a R20 card tip to the member account with the R100 sale; staff tip stays earned and income is unchanged', async () => {
    await addTip();
    const p = await preview();
    expect(p).toMatchObject({ amount: 100, tip_amount: 20, tip_staff_name: 'Zaine', projected_owing: 120 });
    await save(p.expected);
    expect((await sql`SELECT sum(debit-credit)::float amount FROM club_journal_entries WHERE account='debtors' AND club_member_id=${member}`)[0].amount).toBe(120);
    expect((await sql`SELECT sum(credit-debit)::float amount FROM club_journal_entries WHERE account='bar_income'`)[0].amount).toBe(120);
    expect((await sql`SELECT sum(debit-credit)::float amount FROM club_journal_entries WHERE account='bank_current'`)[0].amount).toBe(0);
    expect((await sql`SELECT status,method,amount::float amount,club_member_id FROM bar_tips`)[0]).toMatchObject({ status: 'earned', method: 'member_account', amount: 20, club_member_id: member });
    expect((await sql`SELECT (totals#>>'{methods,card_bar,tips}')::float card,(totals#>>'{methods,member_account,tips}')::float account,card_expected::float expected,card_counted::float counted FROM bar_cash_ups`)[0]).toEqual({ card: 0, account: 20, expected: 0, counted: 120 });
    expect((await sql`SELECT sum(debit-credit)::float net FROM club_journal_entries`)[0].net).toBe(0);
  });
  it('retry cannot charge the tip twice', async () => {
    await addTip(); const p = await preview(); await save(p.expected); await save(p.expected);
    expect((await sql`SELECT sum(debit)::float amount FROM club_journal_entries WHERE account='debtors'`)[0].amount).toBe(120);
  });
  it('counts the tip against the member-account limit', async () => {
    await addTip();
    await sql`UPDATE club_bar_settings SET bar_allow_member_debit=false`;
    await sql`INSERT INTO club_journal_entries(club_id,account,debit,credit,club_member_id) VALUES(${club},'debtors',190,0,${member})`;
    await expect(preview()).rejects.toThrow('ACCOUNT_LIMIT');
  });
  it('refuses a tip that is not a completed card tip', async () => { await addTip('pending'); await expect(preview()).rejects.toThrow('finance review'); });
  it('refuses a tip whose recorded accounting does not match', async () => {
    await addTip(); await sql`UPDATE club_journal_entries SET debit=15 WHERE journal_ref=${tipId} AND account='bank_current'`;
    await expect(preview()).rejects.toThrow('tip accounting');
  });
  it('retains member-account limits', async () => {
    await sql`UPDATE club_bar_settings SET bar_allow_member_debit=false`;
    await sql`INSERT INTO club_journal_entries(club_id,account,debit,credit,club_member_id) VALUES(${club},'debtors',250,0,${member})`;
    await expect(preview()).rejects.toThrow('ACCOUNT_LIMIT');
  });
});