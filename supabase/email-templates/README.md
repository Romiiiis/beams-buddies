# Jobuls auth emails

Paste each file into Supabase: Authentication > Emails > Templates (project Jobuls Sydney).
Set the sender first under Authentication > Emails > SMTP Settings (Resend, sender no-reply@mail.jobuls.app, name Jobuls).

| Template in Supabase | File | Subject line |
|---|---|---|
| Reset password | reset-password.html | Reset your Jobuls password |
| Confirm sign up | confirm-signup.html | Confirm your Jobuls email |
| Magic link | magic-link.html | Your Jobuls sign-in link |

The templates use Supabase's own `{{ .ConfirmationURL }}` placeholder for the button, so leave that part as it is.
The logo loads from https://jobuls.app/jobuls-logo.png.
