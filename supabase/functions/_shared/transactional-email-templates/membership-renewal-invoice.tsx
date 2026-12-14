import * as React from 'npm:react@18.3.1'
import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from 'npm:@react-email/components@0.0.22'
import type { TemplateEntry } from './registry.ts'

interface Props {
  memberName?: string
  clubName?: string
  invoiceNumber?: string
  feeLabel?: string
  amount?: number | string
  /** Invoice date: the renewal date. */
  issueDate?: string
  /** Last day to pay a once-off fee. */
  dueDate?: string
  bankName?: string
  bankAccountName?: string
  bankAccountNumber?: string
  bankBranchCode?: string
  bankReference?: string
  paymentUrl?: string
  payNowUrl?: string
  earlyBonusPercent?: string
  earlyBonusPayBy?: string
  earlyBonusAmount?: number | string
  recurringLabel?: string
  recurringUrl?: string
  recurringSetupUrl?: string
  recurringMonthlyFee?: number | string
  /** Set when the member's recurring payment is already active: the email confirms it instead of offering ways to pay. */
  recurringActiveMonthly?: number | string
  recurringActiveDay?: number | string
  paidSoFar?: number | string
  balance?: number | string
}

const fmtAmount = (a: number | string | undefined) => {
  const n = typeof a === 'number' ? a : parseFloat(a || '0')
  return `R ${(isFinite(n) ? n : 0).toFixed(2)}`
}

const Email = ({
  memberName = 'Member',
  clubName = 'Your Club',
  invoiceNumber = '',
  feeLabel = 'Annual Membership Renewal',
  amount = 0,
  issueDate = '',
  dueDate = '',
  bankName,
  bankAccountName,
  bankAccountNumber,
  bankBranchCode,
  bankReference,
  paymentUrl,
  payNowUrl,
  earlyBonusPercent,
  earlyBonusPayBy,
  earlyBonusAmount,
  recurringLabel,
  recurringUrl,
  recurringSetupUrl,
  recurringMonthlyFee,
  recurringActiveMonthly,
  recurringActiveDay,
  paidSoFar,
  balance,
}: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{`${clubName} — ${feeLabel} (${invoiceNumber})`}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Heading style={h1}>{clubName}</Heading>
        <Text style={text}>Hi {memberName},</Text>
        {recurringActiveMonthly ? (
          <>
            <Section style={okCard}>
              <Text style={{ ...text, margin: 0, fontWeight: 700, color: '#1E5F3A' }}>
                Your monthly card payment has been set up successfully
              </Text>
              <Text style={{ ...text, margin: '6px 0 0' }}>
                <strong>{fmtAmount(recurringActiveMonthly)}</strong> is collected from your card
                {recurringActiveDay ? <> on <strong>day {recurringActiveDay}</strong> of each month</> : ' each month'} until
                the fee below is paid. You do not need to make any other payment.
              </Text>
            </Section>
            <Text style={text}>
              The fee below has been added to your member account at {clubName}, at the monthly payment rate.
              Your invoice is attached to this email.
            </Text>
          </>
        ) : (
          <Text style={text}>
            The fee below has been added to your member account at {clubName}.
            Your invoice is attached to this email. You can pay now online, or by EFT using
            the bank details below.
          </Text>
        )}

        <Section style={card}>
          <Row label="Invoice #" value={invoiceNumber} />
          {issueDate ? <Row label="Invoice Date" value={issueDate} /> : null}
          <Row label="Item" value={feeLabel} />
          <Row label="Amount" value={fmtAmount(amount)} />
          {recurringActiveMonthly && Number(paidSoFar) > 0 ? <Row label="Paid so far" value={fmtAmount(paidSoFar)} /> : null}
          {recurringActiveMonthly && balance !== undefined ? <Row label="Still to be collected monthly" value={fmtAmount(balance)} /> : null}
          {!recurringActiveMonthly && <Row label="Due Date" value={dueDate} />}
        </Section>

        {!recurringActiveMonthly && dueDate ? (
          <Text style={text}>
            <strong>Final date for payment: {dueDate}.</strong>
            {recurringLabel ? ' This date applies when you pay once-off. If you choose the monthly card payment below, your payments are collected on the monthly dates you set up instead.' : null}
          </Text>
        ) : null}

        {recurringActiveMonthly && paymentUrl ? (
          <Text style={text}>
            You can see your payments, or stop the monthly payment, under <strong>My Account</strong> in SquashHub
            {' '}(<a href={paymentUrl} style={{ color: '#1E3A5F' }}>open My Account</a>).
          </Text>
        ) : null}

        {earlyBonusPercent && earlyBonusPayBy && (
          <Section style={bonusCard}>
            <Text style={{ ...text, margin: 0, fontWeight: 700, color: '#1E3A5F' }}>
              Early payment bonus: {earlyBonusPercent}% back on your account
            </Text>
            <Text style={{ ...text, margin: '6px 0 0' }}>
              Pay this fee in full by <strong>{earlyBonusPayBy}</strong> and {clubName} adds {earlyBonusPercent}%
              {earlyBonusAmount ? <> (<strong>{fmtAmount(earlyBonusAmount)}</strong>)</> : null} to your member account as credit.
              You can use it for court lights or anything else on your account.
            </Text>
          </Section>
        )}

        {!recurringActiveMonthly && (payNowUrl || paymentUrl) && (
          <>
            <Heading as="h2" style={h2}>{recurringLabel ? 'Option 1: Pay once-off online' : 'Pay online now'}</Heading>
            {payNowUrl && (
              <>
                <Text style={text}>Pay this invoice directly online — no sign-in needed:</Text>
                <Text style={text}>
                  <a href={payNowUrl} style={{ backgroundColor: '#1E3A5F', color: '#ffffff', padding: '10px 18px', borderRadius: '6px', textDecoration: 'none', fontWeight: 600, display: 'inline-block' }}>Pay now online</a>
                </Text>
              </>
            )}
            {paymentUrl && (
              <>
                <Text style={text}>
                  Or sign in, go to <strong>My Account</strong> and choose the payment or top-up option:
                </Text>
                <Text style={text}>
                  <a href={paymentUrl} style={{ backgroundColor: '#ffffff', color: '#1E3A5F', border: '2px solid #1E3A5F', padding: '8px 16px', borderRadius: '6px', textDecoration: 'none', fontWeight: 600, display: 'inline-block' }}>Sign in to My Account</a>
                </Text>
              </>
            )}
          </>
        )}

        {recurringLabel && (
          <>
            <Heading as="h2" style={h2}>Option 2: Pay monthly by card (recurring payment)</Heading>
            <Text style={text}>
              You can pay this fee in monthly instalments by card instead of all at once. You choose the number of
              months and the day of the month.
              {recurringMonthlyFee ? <> Paid monthly, the fee is <strong>{fmtAmount(recurringMonthlyFee)} per month</strong> ({fmtAmount(Number(recurringMonthlyFee) * 12)} for the year); over fewer months the same total is spread over the months you choose.</> : null}
              {' '}There are two ways to set it up:
            </Text>
            {recurringSetupUrl && (
              <>
                <Text style={text}>
                  <strong>Use the button below</strong> — no sign-in needed. A parent may also use it to set up the
                  monthly payment for a child with their own card.
                </Text>
                <Text style={text}>
                  <a href={recurringSetupUrl} style={{ backgroundColor: '#1E3A5F', color: '#ffffff', padding: '10px 18px', borderRadius: '6px', textDecoration: 'none', fontWeight: 600, display: 'inline-block' }}>Set up recurring payment</a>
                </Text>
              </>
            )}
            <Text style={text}>
              {recurringSetupUrl ? 'Or log' : 'Log'} on to SquashHub, go to <strong>My Account</strong> and choose{' '}
              <strong>Set up monthly card payment</strong>
              {recurringUrl ? <> (<a href={recurringUrl} style={{ color: '#1E3A5F' }}>open My Account</a>)</> : null}.
            </Text>
            {earlyBonusPercent && earlyBonusPayBy && (
              <Text style={muted}>
                The early payment bonus applies only when the full fee is paid by {earlyBonusPayBy}; monthly payments do not earn it.
              </Text>
            )}
          </>
        )}

        {!recurringActiveMonthly && bankAccountNumber && (
          <>
            <Heading as="h2" style={h2}>Or pay by EFT</Heading>
            <Section style={card}>
              {bankName && <Row label="Bank" value={bankName} />}
              {bankAccountName && <Row label="Account Name" value={bankAccountName} />}
              <Row label="Account #" value={bankAccountNumber} />
              {bankBranchCode && <Row label="Branch Code" value={bankBranchCode} />}
              {bankReference && <Row label="Reference" value={bankReference} />}
            </Section>
          </>
        )}

        <Hr style={hr} />
        <Text style={muted}>
          Thank you for your continued membership at {clubName}.
        </Text>
      </Container>
    </Body>
  </Html>
)

const Row = ({ label, value }: { label: string; value: string }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0' }}>
    <Text style={{ ...muted, margin: 0 }}>{label}</Text>
    <Text style={{ ...text, margin: 0, fontWeight: 600 }}>{value}</Text>
  </div>
)

export const template = {
  component: Email,
  subject: (d: Record<string, any>) => d.recurringActiveMonthly
    ? `${d.clubName || 'Club'} — Monthly payment set up: ${d.feeLabel || 'Membership invoice'} (${d.invoiceNumber || ''})`.trim()
    : `${d.clubName || 'Club'} — ${d.feeLabel || 'Membership Renewal Invoice'} (${d.invoiceNumber || ''})`.trim(),
  displayName: 'Membership Renewal Invoice',
  previewData: {
    memberName: 'Jane Smith',
    clubName: 'Nelspruit Squash Club',
    invoiceNumber: 'NSC-2027-00042',
    feeLabel: 'Renewal Fees 2027 — Pensioners',
    amount: 850,
    issueDate: '1 January 2027',
    dueDate: '31 January 2027',
    bankName: 'FNB',
    bankAccountName: 'Nelspruit Squash Club',
    bankAccountNumber: '1234567890',
    bankBranchCode: '250655',
    bankReference: 'NSC-00042',
  },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, sans-serif', WebkitTextSizeAdjust: '100%', textSizeAdjust: '100%' }
const container = { padding: '24px', maxWidth: '560px' }
const h1 = { color: '#1E3A5F', fontSize: '22px', margin: '0 0 16px' }
const h2 = { color: '#1E3A5F', fontSize: '16px', margin: '24px 0 8px' }
const text = { color: '#111', fontSize: '14px', lineHeight: '20px', margin: '8px 0' }
const muted = { color: '#666', fontSize: '13px', margin: '8px 0' }
const card = {
  backgroundColor: '#f6f8fb',
  border: '1px solid #e3e8f0',
  borderRadius: '8px',
  padding: '12px 16px',
}
const bonusCard = {
  backgroundColor: '#fff8e6',
  border: '1px solid #f0c75e',
  borderRadius: '8px',
  padding: '12px 16px',
  margin: '16px 0 0',
}
const okCard = {
  backgroundColor: '#eef8f1',
  border: '1px solid #9fd3b1',
  borderRadius: '8px',
  padding: '12px 16px',
  margin: '0 0 12px',
}
const hr = { borderColor: '#e3e8f0', margin: '24px 0' }
