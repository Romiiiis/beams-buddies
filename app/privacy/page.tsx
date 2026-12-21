import type { Metadata } from 'next'
import { LegalPage } from '@/components/LegalPage'

export const metadata: Metadata = { title: 'Privacy Policy - Jobyra' }

export default function Privacy() {
  return <LegalPage title="Privacy Policy" updated="21 December 2026" sections={[
    { title: 'What this covers', text: ['How Jobyra handles personal information, both about the businesses that use it and about the customers those businesses add. We follow the Australian Privacy Principles.'] },
    { title: 'What we collect', text: ['About you: your name, email, phone, business details, your team members, and your plan and payment status. Card numbers are entered with Stripe and never reach Jobyra.', 'What you add: your customers\' names, contact details and addresses, their jobs, photos, signatures, quotes, invoices, visits and messages.', 'If you connect an email account: the messages between you and your customers, so they can be shown and replied to in Jobyra.'] },
    { title: 'Why we use it', text: ['To run the service: keeping your records, sending the emails, texts and notifications you ask for, taking payments, giving support and keeping accounts secure. We do not sell personal information and we do not use your customers\' details for our own marketing.'] },
    { title: 'Who processes it', text: ['We use Supabase (database and sign-in, held in Sydney), Vercel (hosting), Stripe (payments) and Resend (email). If you use them, Anthropic processes what you say or type to the voice assistant, and Google or Microsoft provide your connected mailbox. Some of these companies may process data outside Australia.'] },
    { title: 'Email from Google', text: ['Jobyra\'s use of information received from Google APIs follows the Google API Services User Data Policy, including the Limited Use requirements. It is used only to show and send your customer email inside Jobyra, and you can disconnect at any time.'] },
    { title: 'On your device', text: ['Jobyra uses browser storage to keep you signed in and to load pages quickly. It does not use advertising cookies.'] },
    { title: 'Keeping and deleting', text: ['We keep information while your account is open, then delete it on request unless the law requires us to keep it.'] },
    { title: 'Access, correction and complaints', text: ['You can ask to see, correct or delete your information. If you are a customer of a business that uses Jobyra, ask that business first. If you are not satisfied with our answer you can contact the Office of the Australian Information Commissioner.'] },
  ]} />
}
