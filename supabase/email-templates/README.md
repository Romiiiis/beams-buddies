# Jobyra auth emails

Paste each file into Supabase: Authentication > Emails > Templates (project Jobyra Sydney).
Set the sender first under Authentication > Emails > SMTP Settings (Resend, sender no-reply@mail.jobyra.app, name Jobyra).

| Template in Supabase | File | Subject line |
|---|---|---|
| Reset password | reset-password.html | Reset your Jobyra password |
| Confirm sign up | confirm-signup.html | Confirm your Jobyra email |
| Magic link | magic-link.html | Your Jobyra sign-in link |

The templates use Supabase's own `{{ .ConfirmationURL }}` placeholder for the button, so leave that part as it is.
The logo loads from https://jobyra.app/jobyra-logo.png.
