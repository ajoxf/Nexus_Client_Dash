# Email setup (invitations and password resets)

Nordstar Access sends only two kinds of email, both through Supabase:

- **Invitation**: when the admin invites a client or staff member. The link lets them choose a password.
- **Password reset**: when someone clicks "Forgot your password?", or the admin clicks
  "Send password reset email" on a login.

Supabase's built-in email is for testing only. It delivers only to members of your Supabase team, and
only a few messages an hour. **Real clients will not receive anything until these steps are done.**

You need a domain you own, for example `yourfirm.com`. Email cannot be sent "from" a Gmail address.

The steps below use **Resend** (simple, with a free tier of a few thousand emails a month). Postmark,
Amazon SES and SendGrid work the same way: each gives you DNS records to add and an SMTP host, user and password.

---

## 1. Create the sending service and verify your domain

1. Sign up at resend.com.
2. **Domains → Add domain**. Use a subdomain kept for this purpose, e.g. `mail.yourfirm.com`, and pick a
   region close to your clients.
3. Resend shows 3 or 4 DNS records (SPF and DKIM as `TXT`, and an `MX` record for bounces). Add them at
   the company that hosts your domain's DNS (GoDaddy, Cloudflare, Namecheap…), exactly as shown.
4. Wait until Resend shows the domain as **Verified** (minutes to a few hours).
5. Recommended: add a DMARC record at your DNS host, so mail is trusted by Gmail and Outlook:
   - Type `TXT`, name `_dmarc.mail.yourfirm.com`, value `v=DMARC1; p=none;`
6. **API keys → Create API key**: permission **Sending access**, limited to that domain.
   Copy it straight into Supabase in step 2. Do not save it in a file, email it, or paste it into a chat.

## 2. Connect it to Supabase

Supabase dashboard → project **nexus-client-dash** → **Authentication**:

1. **Emails → SMTP Settings → Enable custom SMTP**:
   - Sender email: `no-reply@mail.yourfirm.com`
   - Sender name: `Nordstar Access`
   - Host: `smtp.resend.com`
   - Port: `465`
   - Username: `resend`
   - Password: the API key from step 1.6
   - Save.
2. **Rate limits**: set "Emails sent per hour" to about 30. That is plenty for 20 clients and still
   stops anyone misusing the reset form.
3. **URL Configuration**:
   - Site URL: `https://access.nordstarpro.com`
   - Redirect URLs: add the same address.
4. **Emails → Templates**:
   - **Invite user**: subject `Your Nordstar Access account`; replace the body with the whole contents of
     `supabase/templates/invite.html` (from `<!DOCTYPE html>` to `</html>`).
   - **Reset password**: subject `Reset your Nordstar Access password`; replace the body with the whole contents of
     `supabase/templates/recovery.html`.

   Both emails use the portal's look (navy header, gold rule, white panel) and are built with tables and
   inline styles so they display the same in Outlook, Gmail and Apple Mail. Keep the
   `{{ .SiteURL }}` and `{{ .TokenHash }}` parts exactly as they are.

   These links go to a page with a **Continue** button, so a link-scanning email filter cannot use up
   the one-time link before the person clicks it.
5. **Sign In / Providers**: make sure **"Allow new users to sign up" is off**. Only invited people get logins.

## 3. Test with your own address

1. Sign in as admin, go to **Staff logins**, and invite your own email as an accountant.
2. The email should arrive within a minute, from `Nordstar Access <no-reply@mail.yourfirm.com>`.
   Check that it is not in spam, and that the link opens `https://access.nordstarpro.com/auth/confirm`.
3. Set a password, set up the authenticator, and check you land on the client list.
4. As admin, click **Send password reset email** on that login and check the reset email arrives too.
5. Disable the test login afterwards (Staff logins → Disable login).

If an email does not arrive, look in Resend → **Logs**: it shows each message and why one was refused.

## What the admin can and cannot do with logins

- The **username is the email address**. People choose their own password (at least 12 characters, with
  upper- and lower-case letters and digits) and set up an authenticator app at first sign-in.
- **Nobody can see a password**, including the admin: passwords are stored only in a scrambled
  (hashed) form that cannot be turned back into the password.
- The admin can **send a password reset email**, **reset the authenticator** (for a new phone), and
  **disable or re-enable** a login. Every one of these actions is recorded in the audit log.
