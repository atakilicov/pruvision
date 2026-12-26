import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    fileParallelism: false,
    env: { NODE_ENV: 'test', AUTH_RATE_LIMIT_PER_MINUTE: '10000', OUTBOX_POLL_MS: '0', SESSION_CLOCK_MS: '0', DEVICE_PRESENCE_MS: '0', RETENTION_MS: '0', SIS_SYNC_MS: '0', SIS_PUSH_MS: '0', MQTT_URL: '' },
  },
});
