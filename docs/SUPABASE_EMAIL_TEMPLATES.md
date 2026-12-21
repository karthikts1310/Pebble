# Supabase Email Templates for Pebble

Since your Gmail SMTP is already configured in Supabase (`mzrrizcizygjaslvdixg`), paste these templates into **Supabase Dashboard → Authentication → Email Templates**.

> **Important Settings Check:**
> - **Authentication → Providers → Email → Confirm email:** Enabled (`ON`)
> - **Authentication → Providers → Email → Email OTP Length:** `6` digits
> - **Authentication → Providers → Email → Email OTP Expiration:** `3600` seconds (1 hour default)
> - **Authentication → URL Configuration → Site URL:** Your production Vercel URL (e.g., `https://pebble.example.com`)
> - **Authentication → URL Configuration → Redirect URLs:** Add `http://localhost:3000/**` and your production URL `https://your-domain.vercel.app/**`

---

## 1. Confirm signup

**Subject:** `Your Pebble verification code: {{ .Token }}`

**Body (HTML):**
```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Verify your email — Pebble</title>
  </head>
  <body style="margin:0;padding:0;background-color:#F8F7FC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#14121F;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:40px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:460px;background-color:#FFFFFF;border:1px solid #E4DFF2;border-radius:16px;padding:32px;">
            <tr>
              <td style="padding-bottom:20px;">
                <span style="display:inline-block;width:10px;height:10px;border-radius:999px;background-color:#580CF1;margin-right:8px;vertical-align:middle;"></span>
                <span style="font-size:18px;font-weight:700;letter-spacing:-0.02em;vertical-align:middle;">Pebble</span>
              </td>
            </tr>
            <tr>
              <td style="font-size:22px;font-weight:700;letter-spacing:-0.02em;padding-bottom:8px;">
                Verify your email
              </td>
            </tr>
            <tr>
              <td style="font-size:14px;line-height:1.6;color:#5B5675;padding-bottom:24px;">
                Welcome to Pebble! Enter this 6-digit verification code in the app to confirm your email address and open your workspace.
              </td>
            </tr>
            <tr>
              <td align="center" style="background-color:#F1EEFA;border:1px solid #CEBAFC;border-radius:12px;padding:20px;margin-bottom:24px;">
                <span style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:32px;font-weight:700;letter-spacing:0.28em;color:#4107E3;">
                  {{ .Token }}
                </span>
              </td>
            </tr>
            <tr>
              <td style="font-size:12px;line-height:1.6;color:#8E88A8;padding-top:20px;">
                This code expires in 1 hour. If you didn&rsquo;t create a Pebble account, you can safely ignore this email.
              </td>
            </tr>
            <tr>
              <td style="border-top:1px solid #E4DFF2;margin-top:24px;padding-top:16px;font-size:12px;color:#8E88A8;">
                Pebble by TrexaSoft
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
```

---

## 2. Reset password

**Subject:** `Reset your Pebble password`

**Body (HTML):**
> Note: This template supports **both** the 6-digit recovery code (`{{ .Token }}`) **and** the direct PKCE link (`/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password`), so users can reset seamlessly on mobile or desktop.

```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Reset your password — Pebble</title>
  </head>
  <body style="margin:0;padding:0;background-color:#F8F7FC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#14121F;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:40px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:460px;background-color:#FFFFFF;border:1px solid #E4DFF2;border-radius:16px;padding:32px;">
            <tr>
              <td style="padding-bottom:20px;">
                <span style="display:inline-block;width:10px;height:10px;border-radius:999px;background-color:#580CF1;margin-right:8px;vertical-align:middle;"></span>
                <span style="font-size:18px;font-weight:700;letter-spacing:-0.02em;vertical-align:middle;">Pebble</span>
              </td>
            </tr>
            <tr>
              <td style="font-size:22px;font-weight:700;letter-spacing:-0.02em;padding-bottom:8px;">
                Reset your password
              </td>
            </tr>
            <tr>
              <td style="font-size:14px;line-height:1.6;color:#5B5675;padding-bottom:20px;">
                We received a request to reset your Pebble password. Click the button below or enter the 6-digit recovery code in the app.
              </td>
            </tr>
            <tr>
              <td align="center" style="padding-bottom:20px;">
                <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password" style="display:inline-block;background-color:#580CF1;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;padding:12px 24px;border-radius:10px;">
                  Reset Password
                </a>
              </td>
            </tr>
            <tr>
              <td align="center" style="background-color:#F1EEFA;border:1px solid #CEBAFC;border-radius:12px;padding:14px;">
                <div style="font-size:11px;color:#5B5675;margin-bottom:4px;">Or use this recovery code</div>
                <span style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:24px;font-weight:700;letter-spacing:0.24em;color:#4107E3;">
                  {{ .Token }}
                </span>
              </td>
            </tr>
            <tr>
              <td style="font-size:12px;line-height:1.6;color:#8E88A8;padding-top:20px;">
                If you didn&rsquo;t request a password reset, you can safely ignore this email.
              </td>
            </tr>
            <tr>
              <td style="border-top:1px solid #E4DFF2;margin-top:24px;padding-top:16px;font-size:12px;color:#8E88A8;">
                Pebble by TrexaSoft
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
```
