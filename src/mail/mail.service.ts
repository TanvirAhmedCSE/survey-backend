import { BadGatewayException, Injectable, Logger } from '@nestjs/common';

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

@Injectable()
export class MailService {
  private readonly log = new Logger(MailService.name);

  async sendVerificationCode(to: string, name: string, code: string) {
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
          sender: { email: senderEmail, name: process.env.BREVO_SENDER_NAME || 'Survey Builder' },
          to: [{ email: to, name }],
          subject: `${code} is your Survey Builder verification code`,
          htmlContent: `
            <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#1c1e1d">
              <h2 style="margin:0 0 12px">Verify your email</h2>
              <p>Hi ${escapeHtml(name)}, use this code to finish creating your account:</p>
              <p style="font-size:32px;font-weight:800;letter-spacing:8px;margin:20px 0">${code}</p>
              <p style="color:#656b67;font-size:14px">This code expires in 10 minutes. If you did not sign up, you can ignore this email.</p>
            </div>`,
          textContent: `Your Survey Builder verification code is ${code}. It expires in 10 minutes.`,
        }),
        signal: AbortSignal.timeout(10000),
      });
    } catch (e) {
      this.log.error(`Brevo request failed: ${(e as Error).message}`);
      throw new BadGatewayException('Could not send the verification email. Please try again.');
    }

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      this.log.error(`Brevo responded ${res.status}: ${detail}`);
      throw new BadGatewayException('Could not send the verification email. Please try again.');
    }
  }
}