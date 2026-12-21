import type { Metadata } from 'next'
import { LegalPage } from '@/components/LegalPage'

export const metadata: Metadata = { title: 'Terms of Service - Jobyra' }

export default function Terms() {
  return <LegalPage title="Terms of Service" updated="21 December 2026" sections={[
    { title: 'The service', text: ['Jobyra is software for trade and service businesses to manage customers, jobs, quotes, invoices, visits and reminders. These terms apply to the business that holds the account and the people it gives access to. By using Jobyra you agree to them.'] },
    { title: 'Your account', text: ['Give accurate details, keep your password private and tell us if you think someone else has used your account. You are responsible for what is done under it.'] },
    { title: 'Free trial', text: ['New accounts get 14 days free with every feature on. When the trial ends the account is locked until you choose a plan and pay. Your records are kept while it is locked.'] },
    { title: 'Payment and cancelling', text: ['Plans and add-ons are charged in Australian dollars, GST included, in advance, monthly or yearly, and renew until cancelled. Payments are handled by Stripe.', 'You can cancel at any time on the Plans page. You keep access until the end of the period you have paid for and are not charged again. We do not refund part of a period already paid, except where the law requires it.', 'If a payment fails we try again. After 7 days without payment the account is locked until it is paid. We will give you notice before changing a price.'] },
    { title: 'Your data', text: ['The information you put into Jobyra belongs to you. You allow us to store and process it to run the service. You can ask for a copy of it or for your account to be deleted.'] },
    { title: 'Using Jobyra fairly', text: ['Only store information you are entitled to hold. Only send messages to people who expect them, include a way to stop marketing messages, and follow the Spam Act 2003. Do not try to break, overload or copy the service, or use it for anything unlawful. We may suspend an account that does.'] },
    { title: 'Money between you and your customers', text: ['Card payments from your customers go to your own Stripe account under Stripe\'s terms. You are responsible for your quotes, invoices, tax and the work you do.'] },
    { title: 'Availability', text: ['We aim to keep Jobyra running and your data safe, but we cannot promise it will never be interrupted or free of errors. Keep your own copies of records you are required by law to keep.'] },
    { title: 'Liability', text: ['Nothing in these terms limits rights you have under the Australian Consumer Law. Apart from those rights, and as far as the law allows, we are not liable for lost profit or other indirect loss, and our total liability is limited to what you paid us in the 12 months before the claim.'] },
    { title: 'Changes and law', text: ['We may update these terms and will tell you about important changes. The laws of New South Wales, Australia apply.'] },
  ]} />
}
