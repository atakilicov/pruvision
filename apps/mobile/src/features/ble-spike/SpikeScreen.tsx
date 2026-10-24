import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, useColorScheme } from 'react-native';

import { CASES, LAYOUTS, type LayoutId, type ScanCase, type SpikePlatform } from './cases';
import { labelToken, type CaseSummary, type Observation } from './recorder';
import { spike } from './spike';

const PLATFORM = Platform.OS as SpikePlatform;
const ROTATE_SECONDS = 20;

const LIGHT = {
  background: '#F2F2F7',
  cell: '#FFFFFF',
  label: '#000000',
  secondary: '#3C3C4399',
  separator: '#C6C6C8',
  tint: '#007AFF',
  green: '#34C759',
  red: '#FF3B30',
  orange: '#FF9500',
};
const DARK: typeof LIGHT = {
  background: '#000000',
  cell: '#1C1C1E',
  label: '#FFFFFF',
  secondary: '#EBEBF599',
  separator: '#38383A',
  tint: '#0A84FF',
  green: '#30D158',
  red: '#FF453A',
  orange: '#FF9F0A',
};

export function SpikeScreen() {
  const colors = useColorScheme() === 'dark' ? DARK : LIGHT;
  const s = useSyncExternalStore(spike.subscribe, spike.getSnapshot);
  const [selected, setSelected] = useState<ScanCase | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    void spike.start();
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  const cases = CASES.filter((c) => c.platform === PLATFORM);
  const layouts = LAYOUTS.filter((l) => l.platforms.includes(PLATFORM));
  const running = s.current;

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentInsetAdjustmentBehavior="automatic">
      <Section title="Status" colors={colors}>
        <Row colors={colors} label="Bluetooth" value={s.bleState} />
        <Row
          colors={colors}
          label="Collector"
          value={
            s.upload.url
              ? `${s.upload.sent} sent · ${s.upload.pending} queued${s.upload.lastError ? ` · ${s.upload.lastError}` : ''}`
              : 'no Metro host'
          }
          tone={s.upload.lastError ? 'red' : undefined}
        />
        {s.message ? <Row colors={colors} label="Error" value={s.message} tone="red" /> : null}
      </Section>

      {running ? (
        <Section title={`Running ${running.scanCase.id}`} colors={colors}>
          <Text style={[styles.note, { color: colors.label }]}>{running.scanCase.question}</Text>
          <Text style={[styles.note, { color: colors.secondary }]}>
            Source: {running.scanCase.source}. {phaseHint(running.scanCase)}
          </Text>
          <SummaryRows colors={colors} summary={running.summary} />
          <Button colors={colors} title="Stop and save" onPress={() => void spike.stopCase()} tone="red" />
        </Section>
      ) : null}

      <Section title={`Scan cases (${PLATFORM})`} colors={colors}>
        {cases.map((c) => {
          const done = s.finished.find((f) => f.caseId === c.id);
          return (
            <Pressable key={c.id} onPress={() => setSelected(selected?.id === c.id ? null : c)}>
              <View style={[styles.caseRow, { borderBottomColor: colors.separator }]}>
                <Text style={[styles.caseId, { color: colors.tint }]}>{c.id}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.label }}>{c.question}</Text>
                  <Text style={[styles.small, { color: colors.secondary }]}>
                    {filterName(c)} · {c.phase} · {c.minutes} min
                    {done ? ` · done: ${verdict(done)}` : ''}
                  </Text>
                </View>
              </View>
              {selected?.id === c.id ? (
                <View style={styles.expanded}>
                  <Text style={[styles.small, { color: colors.secondary }]}>Source: {c.source}</Text>
                  <Text style={[styles.small, { color: colors.secondary }]}>{phaseHint(c)}</Text>
                  <Button
                    colors={colors}
                    title={`Start ${c.id}`}
                    onPress={() => {
                      setSelected(null);
                      void spike.startCase(c);
                    }}
                  />
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </Section>

      <Section title="Advertise (phone as the source)" colors={colors}>
        {s.advertiser ? (
          <>
            <Row colors={colors} label="Layout" value={LAYOUTS.find((l) => l.id === s.advertiser!.layout)!.title} />
            <Row
              colors={colors}
              label="Token"
              value={
                s.advertiser.error
                  ? s.advertiser.error
                  : `W${s.advertiser.window} · next in ${Math.max(0, Math.ceil((s.advertiser.since + s.advertiser.rotateSeconds * 1000 - now) / 1000))} s`
              }
              tone={s.advertiser.error ? 'red' : 'green'}
            />
            <Button colors={colors} title="Stop advertising" onPress={() => void spike.stopAdvertising()} tone="red" />
          </>
        ) : (
          layouts.map((l) => (
            <AdvertiseRow key={l.id} colors={colors} id={l.id} title={l.title} />
          ))
        )}
        <Text style={[styles.small, styles.note, { color: colors.secondary }]}>
          Rotates through the §3.2 test vectors W1, W2, W4 every {ROTATE_SECONDS} s. Keep this phone unlocked
          {PLATFORM === 'ios' ? ' and the app open (iOS advertises UUIDs only in the foreground).' : '.'}
        </Text>
      </Section>

      {s.finished.length > 0 ? (
        <Section title="Results" colors={colors}>
          {s.finished.map((f) => (
            <View key={f.caseId} style={[styles.result, { borderBottomColor: colors.separator }]}>
              <Text style={[styles.caseId, { color: colors.tint }]}>{f.caseId}</Text>
              <View style={{ flex: 1 }}>
                <SummaryRows colors={colors} summary={f} compact />
              </View>
            </View>
          ))}
          <Button colors={colors} title="Share log (JSON)" onPress={() => void spike.share()} />
        </Section>
      ) : null}

      {s.feed.length > 0 ? (
        <Section title="Latest reports" colors={colors}>
          {s.feed.map((o, i) => (
            <FeedRow key={`${o.t}-${i}`} colors={colors} o={o} />
          ))}
        </Section>
      ) : null}
    </ScrollView>
  );
}

function AdvertiseRow({ colors, id, title }: { colors: typeof LIGHT; id: LayoutId; title: string }) {
  return (
    <Pressable onPress={() => void spike.startAdvertising(id, ROTATE_SECONDS)}>
      <View style={[styles.row, { borderBottomColor: colors.separator }]}>
        <Text style={{ color: colors.tint, flex: 1 }}>{title}</Text>
        <Text style={{ color: colors.secondary }}>Start</Text>
      </View>
    </Pressable>
  );
}

function SummaryRows({ colors, summary: f, compact }: { colors: typeof LIGHT; summary: CaseSummary; compact?: boolean }) {
  const lines = [
    `${f.reports} reports in ${f.seconds} s (${Object.entries(f.byApp)
      .map(([k, v]) => `${k} ${v}`)
      .join(', ') || 'none'}) · ${f.others} other devices`,
    `UUID: ${f.uuid.reports} reports, ${f.uuid.tokens.join(', ') || '—'}`,
    `Service data: ${f.serviceData.reports} reports, ${f.serviceData.tokens.join(', ') || '—'}`,
    `Token changes seen: ${f.changesSeen} · first after ${f.firstReportAfter ?? '—'} s · longest gap ${f.longestGap ?? '—'} s`,
    `RSSI ${f.rssi ? `${f.rssi.min}…${f.rssi.max}` : '—'} · fixed UUID listed: ${f.listsServiceUuid ? 'yes' : 'no'} · carriers agree: ${f.carriersAgree ?? '—'}`,
  ];
  return (
    <View style={compact ? undefined : styles.summary}>
      {lines.map((line) => (
        <Text key={line} style={[styles.small, { color: colors.label }]}>
          {line}
        </Text>
      ))}
    </View>
  );
}

function FeedRow({ colors, o }: { colors: typeof LIGHT; o: Observation }) {
  const time = new Date(o.t).toLocaleTimeString();
  const tokens = o.sightings.map((x) => `${x.carrier === 'uuid' ? 'U' : 'D'} ${labelToken(x.token)}`).join('  ');
  return (
    <View style={[styles.feed, { borderBottomColor: colors.separator }]}>
      <Text style={[styles.small, { color: colors.secondary }]}>
        {time} · {o.app} · {o.rssi} dBm · {o.peripheral.slice(0, 8)}
      </Text>
      <Text style={[styles.mono, { color: colors.label }]}>{tokens || 'no token'}</Text>
      {o.raw ? <Text style={[styles.mono, { color: colors.secondary }]}>{o.raw}</Text> : null}
      {o.overflowUuids?.length ? (
        <Text style={[styles.mono, { color: colors.orange }]}>overflow: {o.overflowUuids.join(', ')}</Text>
      ) : null}
    </View>
  );
}

function Section({ title, colors, children }: { title: string; colors: typeof LIGHT; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: colors.secondary }]}>{title.toUpperCase()}</Text>
      <View style={[styles.group, { backgroundColor: colors.cell }]}>{children}</View>
    </View>
  );
}

function Row({
  colors,
  label,
  value,
  tone,
}: {
  colors: typeof LIGHT;
  label: string;
  value: string;
  tone?: 'red' | 'green';
}) {
  return (
    <View style={[styles.row, { borderBottomColor: colors.separator }]}>
      <Text style={{ color: colors.label }}>{label}</Text>
      <Text style={[styles.value, { color: tone ? colors[tone] : colors.secondary }]}>{value}</Text>
    </View>
  );
}

function Button({
  colors,
  title,
  onPress,
  tone,
}: {
  colors: typeof LIGHT;
  title: string;
  onPress: () => void;
  tone?: 'red';
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.button, { opacity: pressed ? 0.5 : 1 }]}>
      <Text style={{ color: tone ? colors.red : colors.tint, fontSize: 17 }}>{title}</Text>
    </Pressable>
  );
}

function filterName(c: ScanCase) {
  const filter = c.filter === 'none' ? 'no filter' : c.filter === 'name' ? 'filter: name PV' : 'filter: fixed UUID';
  return c.platform === 'ios' ? `${filter}, duplicates ${c.allowDuplicates ? 'on' : 'off'}` : filter;
}

function phaseHint(c: ScanCase) {
  if (c.phase === 'foreground') return 'Keep this app open; the screen stays on.';
  return c.platform === 'ios'
    ? 'After starting, press the side button to lock the phone. Unlock and open the app when the time is up.'
    : 'After starting, turn the screen off. Turn it on and open the app when the time is up.';
}

function verdict(f: CaseSummary) {
  const parts = [`U ${f.uuid.reports}`, `D ${f.serviceData.reports}`];
  if (f.byApp.background) parts.push(`bg ${f.byApp.background}`);
  return parts.join(' · ');
}

const styles = StyleSheet.create({
  section: { marginTop: 24, marginHorizontal: 16 },
  sectionTitle: { fontSize: 13, marginLeft: 16, marginBottom: 6 },
  group: { borderRadius: 10, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  value: { flexShrink: 1, textAlign: 'right' },
  caseRow: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  caseId: { fontWeight: '600', width: 28 },
  expanded: { paddingHorizontal: 56, paddingVertical: 8, gap: 4 },
  small: { fontSize: 13 },
  mono: { fontSize: 11, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) },
  note: { paddingHorizontal: 16, paddingTop: 10 },
  summary: { paddingHorizontal: 16, paddingVertical: 10, gap: 2 },
  result: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  feed: { paddingHorizontal: 16, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, gap: 2 },
  button: { alignItems: 'center', paddingVertical: 12 },
});
