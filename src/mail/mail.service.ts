import { BadGatewayException, Injectable, Logger } from '@nestjs/common';

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

@Injectable()
export class MailService {
  private readonly log = new Logger(MailService.name);

  private async send(to: string, name: string, subject: string, htmlContent: string, textContent: string) {
    const apiKey = process.env.BREVO_API_KEY;
    const senderEmail = process.env.BREVO_SENDER_EMAIL;
    if (!apiKey || !senderEmail) {
      this.log.error('BREVO_API_KEY or BREVO_SENDER_EMAIL is not set');
      throw new BadGatewayException('Email service is not configured');
    }

    let res;
    try {
      res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': apiKey,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { email: senderEmail, name: process.env.BREVO_SENDER_NAME || 'Survey & Question Builder' },
          to: [{ email: to, name }],
          subject,
          htmlContent,
          textContent,
        }),
        signal: AbortSignal.timeout(10000),
      });
    } catch (e) {
      this.log.error(`Brevo request failed: ${(e as Error).message}`);
      throw new BadGatewayException('Could not send the email. Please try again.');
    }

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      this.log.error(`Brevo responded ${res.status}: ${detail}`);
      throw new BadGatewayException('Could not send the email. Please try again.');
    }
  }

  private codeHtml(name: string, intro: string, code: string, outro: string) {
    return `
      <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#1c1e1d">
        <h2 style="margin:0 0 12px">${intro}</h2>
        <p>Hi ${escapeHtml(name)}, use this code:</p>
        <p style="font-size:32px;font-weight:800;letter-spacing:8px;margin:20px 0">${code}</p>
        <p style="color:#656b67;font-size:14px">${outro}</p>
      </div>`;
  }

  sendVerificationCode(to: string, name: string, code: string) {
    return this.send(
      to,
      name,
      `${code} is your Survey & Question Builder verification code`,
      this.codeHtml(name, 'Verify your email', code, 'This code expires in 10 minutes. If you did not sign up, you can ignore this email.'),
      `Your Survey & Question Builder verification code is ${code}. It expires in 10 minutes.`,
    );
  }

  sendPasswordResetCode(to: string, name: string, code: string) {
    return this.send(
      to,
      name,
      `${code} is your Survey & Question Builder password reset code`,
      this.codeHtml(name, 'Reset your password', code, 'This code expires in 10 minutes. If you did not ask for a reset, you can ignore this email. Your password will not change.'),
      `Your Survey & Question Builder password reset code is ${code}. It expires in 10 minutes.`,
    );
  }
}