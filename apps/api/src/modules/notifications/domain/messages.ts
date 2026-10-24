/** Texts of in-app notifications (S07), in the recipient's language (NFR-U4). */
export type Locale = 'TR' | 'EN';

export type Notice =
  | { type: 'RECORD_VERIFIED'; course: string; when: string }
  | { type: 'REVIEW_REQUIRED'; course: string; when: string; count: number }
  | {
      type: 'REVIEW_DECIDED';
      course: string;
      when: string;
      approved: boolean;
      reason: string;
    }
  | { type: 'SESSION_CANCELLED'; course: string; when: string; reason: string }
  | { type: 'SESSION_MOVED'; course: string; when: string; room: string }
  | {
      type: 'DEVICE_ALERT';
      device: string;
      alert: 'SAFE_HOLD' | 'DEVICE_OFFLINE' | 'OTA_FAILED';
    };

export interface Rendered {
  title: string;
  body: string;
}

export function render(notice: Notice, locale: Locale): Rendered {
  return locale === 'EN' ? english(notice) : turkish(notice);
}

function english(n: Notice): Rendered {
  switch (n.type) {
    case 'RECORD_VERIFIED':
      return {
        title: 'Attendance recorded',
        body: `${n.course}, ${n.when}: you were marked present.`,
      };
    case 'REVIEW_REQUIRED':
      return {
        title:
          n.count === 1
            ? '1 record needs your review'
            : `${n.count} records need your review`,
        body: `${n.course}, ${n.when}: not enough evidence to verify these students automatically.`,
      };
    case 'REVIEW_DECIDED':
      return {
        title: n.approved ? 'Attendance approved' : 'Attendance rejected',
        body: `${n.course}, ${n.when}. Reason: ${n.reason}`,
      };
    case 'SESSION_CANCELLED':
      return {
        title: `${n.course} is cancelled`,
        body: `The lecture on ${n.when} does not take place. ${n.reason}`,
      };
    case 'SESSION_MOVED':
      return {
        title: `${n.course} moved to ${n.room}`,
        body: `The lecture on ${n.when} takes place in ${n.room}.`,
      };
    case 'DEVICE_ALERT':
      return n.alert === 'SAFE_HOLD'
        ? {
            title: `${n.device} is in Safe Hold`,
            body: 'It has no reliable time and stopped broadcasting.',
          }
        : n.alert === 'DEVICE_OFFLINE'
          ? {
              title: `${n.device} is not reporting`,
              body: 'Check its power and the campus network.',
            }
          : {
              title: `Firmware update failed on ${n.device}`,
              body: 'The device rolled back to its previous firmware.',
            };
  }
}

function turkish(n: Notice): Rendered {
  switch (n.type) {
    case 'RECORD_VERIFIED':
      return {
        title: 'Yoklamanız alındı',
        body: `${n.course}, ${n.when}: derste olduğunuz doğrulandı.`,
      };
    case 'REVIEW_REQUIRED':
      return {
        title: `${n.count} kayıt incelemenizi bekliyor`,
        body: `${n.course}, ${n.when}: bu öğrenciler için otomatik doğrulamaya yetecek kanıt yok.`,
      };
    case 'REVIEW_DECIDED':
      return {
        title: n.approved ? 'Yoklamanız onaylandı' : 'Yoklamanız reddedildi',
        body: `${n.course}, ${n.when}. Gerekçe: ${n.reason}`,
      };
    case 'SESSION_CANCELLED':
      return {
        title: `${n.course} iptal edildi`,
        body: `${n.when} tarihindeki ders yapılmayacak. ${n.reason}`,
      };
    case 'SESSION_MOVED':
      return {
        title: `${n.course} ${n.room} sınıfına taşındı`,
        body: `${n.when} tarihindeki ders ${n.room} sınıfında.`,
      };
    case 'DEVICE_ALERT':
      return n.alert === 'SAFE_HOLD'
        ? {
            title: `${n.device} Safe Hold durumunda`,
            body: 'Güvenilir saat bilgisi yok, yayın durduruldu.',
          }
        : n.alert === 'DEVICE_OFFLINE'
          ? {
              title: `${n.device} rapor göndermiyor`,
              body: 'Cihazın elektriğini ve kampüs ağını kontrol edin.',
            }
          : {
              title: `${n.device} güncellemesi başarısız`,
              body: 'Cihaz önceki yazılımına geri döndü.',
            };
  }
}

/** Push text carries no content (NFR-L2): the app fetches the notification from the API. */
export const PUSH_TEXT: Record<Locale, Rendered> = {
  TR: { title: 'PRUVISION', body: 'Yeni bir bildiriminiz var.' },
  EN: { title: 'PRUVISION', body: 'You have a new notification.' },
};

/** "9 Nov, 09:00" or "9 Kas 09:00" in the institution's time zone. */
export function formatWhen(
  date: Date,
  timeZone: string,
  locale: Locale,
): string {
  return date.toLocaleString(locale === 'EN' ? 'en-GB' : 'tr-TR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  });
}
