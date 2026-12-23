import type { Metadata } from 'next'
import { LegalPage } from '@/components/LegalPage'

// The same wording is on the website's privacy page: change both together.
export const metadata: Metadata = { title: 'Privacy Policy - Jobuls' }

export default function Privacy() {
  return <LegalPage title="Privacy Policy" updated="24 December 2026" sections={[
    { title: "Who we are", text: ["Jobuls is operated by Beams Marketing (ABN 28 841 738 429). This policy covers this website and the Jobuls app, and is written to follow the Australian Privacy Principles."] },
    { title: "What we collect", text: ["From you: your name, email, mobile, password, business name, trade, ABN, address, website and team size, and anything you send us through a form or email. From your use of the app: the records you enter about your customers, such as contact details, addresses, jobs, quotes, invoices, visits, photos and signatures. Payment card details go straight to Stripe; we do not store them."] },
    { title: "Why we use it", text: ["To provide your account and the service, send the quotes, invoices, reminders and messages you ask for, take payment, give support, keep the service secure and meet legal obligations. We send you marketing only if you agree, and every marketing email lets you unsubscribe. We do not sell personal information."] },
    { title: "Your customers' information", text: ["When you store details about your own customers, you decide why they are collected and we handle them for you. If one of your customers asks us about their information, we will pass the request to you."] },
    { title: "Who helps us run Jobuls", text: ["We share information only as needed with: Supabase (database and sign-in, hosted in Sydney), Vercel (website and app hosting), Stripe (payments), Resend (email delivery), Google, Apple or Microsoft if you sign in or connect through them, and Anthropic (AI features). We may also disclose information when the law requires it."] },
    { title: "Information sent overseas", text: ["Some of these providers process information outside Australia, including in the United States. This includes requests you make to the voice assistant and the records needed to answer them. If you use your microphone, your browser or phone maker turns speech into text and may process the audio on its own servers."] },
    { title: "Connected Gmail", text: ["If you connect Gmail, Jobuls reads your messages to show them inside the app and sends the emails you write there. Copies of messages are stored in your account with Supabase and Vercel, the providers that host Jobuls, and the access keys to your mailbox are kept encrypted. We do not sell them, send them to Anthropic or any other AI service, or pass them to anyone else unless the law requires it. We do not use them for advertising or to train AI models, and no one at Jobuls reads them unless you ask for help, or it is needed for security or required by law. Jobuls's use of information from Google APIs follows the Google API Services User Data Policy, including its Limited Use requirements. Disconnecting removes the connection and the stored copies."] },
    { title: "Cookies and storage", text: ["We do not use advertising or analytics cookies. Your browser stores what is needed to keep you signed in, remember your preferences and hold your sign-up progress. You can clear this in your browser settings."] },
    { title: "Security and keeping data", text: ["We use encrypted connections and access controls, though no system is completely secure. We keep information while your account is open. If you ask us to delete it, we will within 30 days, except records the law requires us to keep."] },
    { title: "Access, correction and complaints", text: ["You can ask to see, correct or delete your personal information by emailing hello@jobuls.com.au. We aim to reply within 30 days. If you are not satisfied with how we handle a complaint, you can contact the Office of the Australian Information Commissioner at oaic.gov.au."] },
    { title: "Changes", text: ["We will post changes here and tell account holders about important ones. Last updated 24 December 2026."] },
  ]} />
}
