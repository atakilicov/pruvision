export class EnrolmentResponse {
  /** Re-enrol with a new code after this time. */
  expiresAt: Date;
  pollAfterSeconds: number;
}

export class MqttEndpointResponse {
  host: string;
  port: number;
  /** `pv/v1/d/{deviceId}`; see api-design §8 for the topics below it. */
  topicRoot: string;
}

export class PollResultResponse {
  status: 'PENDING' | 'CLAIMED';
  pollAfterSeconds?: number;
  deviceId?: string;
  /** Client certificate for MQTT mutual TLS; CN = deviceId. */
  certificatePem?: string;
  caCertificatePem?: string;
  mqtt?: MqttEndpointResponse;
}
