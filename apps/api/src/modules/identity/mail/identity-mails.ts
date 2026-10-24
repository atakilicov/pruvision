import type { MailMessage } from '../../../shared/mail/mailer.js';

type Locale = 'TR' | 'EN';

interface Recipient {
  to: string;
  fullName: string;
  locale: Locale;
}

export function invitationMail(
  r: Recipient & { institutionName: string; link: string; validDays: number },
): MailMessage {
  return r.locale === 'EN'
    ? {
        to: r.to,
        subject: `Your PRUVISION invitation from ${r.institutionName}`,
        text: `Hello ${r.fullName},\n\n${r.institutionName} has invited you to PRUVISION. Set your password with this link (valid for ${r.validDays} days):\n${r.link}\n`,
      }
    : {
        to: r.to,
        subject: `${r.institutionName} sizi PRUVISION'a davet etti`,
        text: `Merhaba ${r.fullName},\n\n${r.institutionName} sizi PRUVISION'a davet etti. Şifrenizi bu bağlantıyla belirleyin (${r.validDays} gün geçerli):\n${r.link}\n`,
      };
}

export function addedToInstitutionMail(
  r: Recipient & { institutionName: string },
): MailMessage {
  return r.locale === 'EN'
    ? {
        to: r.to,
        subject: `You were added to ${r.institutionName}`,
        text: `Hello ${r.fullName},\n\nYour PRUVISION account now also gives you access to ${r.institutionName}. Choose it after signing in.\n`,
      }
    : {
        to: r.to,
        subject: `${r.institutionName} kurumuna eklendiniz`,
        text: `Merhaba ${r.fullName},\n\nPRUVISION hesabınızla artık ${r.institutionName} kurumuna da erişebilirsiniz. Giriş yaptıktan sonra kurumu seçin.\n`,
      };
}

export function passwordResetMail(
  r: Recipient & { link: string; validMinutes: number },
): MailMessage {
  return r.locale === 'EN'
    ? {
        to: r.to,
        subject: 'Reset your PRUVISION password',
        text: `Hello ${r.fullName},\n\nUse this link to set a new password (valid for ${r.validMinutes} minutes):\n${r.link}\n\nIf you did not ask for this, you can ignore this e-mail.\n`,
      }
    : {
        to: r.to,
        subject: 'PRUVISION şifre sıfırlama',
        text: `Merhaba ${r.fullName},\n\nYeni şifre belirlemek için bu bağlantıyı kullanın (${r.validMinutes} dakika geçerli):\n${r.link}\n\nBu isteği siz yapmadıysanız bu e-postayı yok sayabilirsiniz.\n`,
      };
}

export function platformRoleGrantedMail(
  r: Recipient & { role: string },
): MailMessage {
  return r.locale === 'EN'
    ? {
        to: r.to,
        subject: 'You are now a PRUVISION platform administrator',
        text: `Hello ${r.fullName},\n\nYour PRUVISION account now has the ${r.role} role. Choose "Platform" after signing in.\n`,
      }
    : {
        to: r.to,
        subject: 'PRUVISION platform yöneticisi oldunuz',
        text: `Merhaba ${r.fullName},\n\nPRUVISION hesabınıza ${r.role} rolü verildi. Giriş yaptıktan sonra "Platform"u seçin.\n`,
      };
}
