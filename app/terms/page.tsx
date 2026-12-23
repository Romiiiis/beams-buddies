import type { Metadata } from 'next'
import { LegalPage } from '@/components/LegalPage'

// The same wording is on the website's terms page: change both together.
export const metadata: Metadata = { title: 'Terms of Service - Jobuls' }

export default function Terms() {
  return <LegalPage title="Terms of Service" updated="22 December 2026" sections={[
    { title: "Who we are", text: ["Jobuls is job management software operated by Beams Marketing (ABN 28 841 738 429) in Australia. \"We\" and \"us\" mean that business. \"You\" means the business or person using Jobuls. By creating an account or using the service you agree to these terms. If you sign up for a business, you confirm you can agree on its behalf."] },
    { title: "Your account", text: ["Give accurate details and keep your password safe. You are responsible for what happens under your account and for the people you let use it. Tell us promptly if you think someone else has access. You must be at least 18."] },
    { title: "Free trial", text: ["New accounts get 14 days free with every feature on. No card is needed to start, and we will not charge you unless you choose a paid plan and pay. When the trial ends the account is locked until you choose a plan. Your records are kept while it is locked."] },
    { title: "Plans, billing and cancelling", text: ["Prices are in Australian dollars. We are not registered for GST, so no GST is added. Paid plans and add-ons are billed monthly or annually in advance and renew automatically until cancelled. Card payments are processed by Stripe. You can cancel at any time on the Plans page. You keep access until the end of the period you have paid for and are not charged again. We do not refund part of a billing period, except where the Australian Consumer Law requires it. If a payment fails, we will ask you to fix it, and after 7 days without payment the account is locked. We will give you at least 30 days' notice of a price increase."] },
    { title: "Your data", text: ["The records you put into Jobuls remain yours. You give us permission to store and process them to provide the service. You can ask us for a copy of your data. Keep your own copy of anything you are legally required to keep."] },
    { title: "Your customers and messages", text: ["You are responsible for having the right to store your customers' details and to contact them. Marketing messages must follow the Spam Act 2003, including consent and a working unsubscribe. You are responsible for the accuracy of your quotes, invoices, tax details and messages."] },
    { title: "Payments from your customers", text: ["Card payments from your customers go to your own Stripe account under Stripe's terms."] },
    { title: "Fair use", text: ["Do not use Jobuls for anything unlawful, to send spam, to upload harmful code, to try to access other accounts, or to copy or resell the service. We may suspend an account that does, or that has unpaid fees. Where it is reasonable to, we will tell you first."] },
    { title: "AI features", text: ["Some features use artificial intelligence. It can mishear or get things wrong, so check what it has added or changed before you rely on it or send it to a customer."] },
    { title: "Availability and other services", text: ["We work to keep Jobuls available and your data safe, but we do not promise it will never be interrupted or free of errors. Features that rely on other companies, such as payments, email and AI, also depend on their services and terms. We may improve or change features, and will give notice before removing something important."] },
    { title: "Our liability", text: ["Nothing in these terms removes rights you have under the Australian Consumer Law. To the extent the law allows, we are not liable for indirect loss or lost profit, and our total liability is limited to supplying the service again or to the fees you paid us in the 12 months before the claim."] },
    { title: "Ending the agreement", text: ["You can stop using Jobuls at any time. We may end the agreement with 30 days' notice, and will refund any fees paid for time after it ends. Before closing your account, ask us for a copy of your data."] },
    { title: "Changes and law", text: ["We may update these terms and will tell account holders about important changes before they apply. If a change puts you at a disadvantage, you can cancel before it applies and we will refund any fees you have paid for time after you cancel. These terms are governed by the law of New South Wales, Australia."] },
  ]} />
}
