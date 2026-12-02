// I07: the course policy within the institution's limits (UC-08). A change is
// a new version for sessions that have not started; past results never change.

import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, Switch, View } from 'react-native';

import { Button, EmptyState, Group, Note, QueryView, Row, Screen, Stepper, layout } from '@/components/ui';
import { useCoursePicker } from '@/features/instructor/CoursePicker';
import { api, call } from '@/lib/api/client';
import { describeError } from '@/lib/api/problem';
import { keys, useCoursePolicy, type CoursePolicy } from '@/lib/api/queries';

type Rules = CoursePolicy['rules'];

export default function Policy() {
  const { courses, course, picker } = useCoursePicker();
  const policy = useCoursePolicy(course?.id);

  return (
    <Screen
      title="Policy"
      subtitle={course ? `${course.code} ${course.title}` : undefined}
      refreshing={policy.isRefetching}
      onRefresh={() => void policy.refetch()}
    >
      <QueryView query={courses}>
        {(page) =>
          page.items.length === 0 ? (
            <EmptyState icon="book-outline" title="No courses" message="Courses you teach appear here." />
          ) : (
            <>
              {picker}
              <QueryView query={policy}>{(p) => <Editor key={`${p.courseId}:${p.version}`} policy={p} />}</QueryView>
            </>
          )
        }
      </QueryView>
    </Screen>
  );
}

function Editor({ policy }: { policy: CoursePolicy }) {
  const qc = useQueryClient();
  const [rules, setRules] = useState<Rules>(policy.rules);
  const [busy, setBusy] = useState(false);
  // Keyed by course and version, so a saved or reloaded policy starts a fresh draft.
  const { limits } = policy;

  const changed = JSON.stringify(rules) !== JSON.stringify(policy.rules);
  const set = (patch: Partial<Rules>) =>
    setRules((r) => {
      const next = { ...r, ...patch };
      return { ...next, requiredCount: Math.min(next.requiredCount, next.windowCount) };
    });

  const done = () => void qc.invalidateQueries({ queryKey: keys.coursePolicy(policy.courseId) });

  const save = async () => {
    setBusy(true);
    try {
      await call(
        api.PUT('/api/v1/courses/{courseId}/policy', {
          params: { path: { courseId: policy.courseId }, header: { 'If-Match': `"${policy.version}"` } },
          body: rules,
        }),
      );
      Alert.alert('Policy saved', 'It applies from the next session that has not started.');
      done();
    } catch (e) {
      Alert.alert('Could not save the policy', describeError(e));
    } finally {
      setBusy(false);
    }
  };

  const revert = async () => {
    setBusy(true);
    try {
      await call(api.DELETE('/api/v1/courses/{courseId}/policy', { params: { path: { courseId: policy.courseId } } }));
      done();
    } catch (e) {
      Alert.alert('Could not change the policy', describeError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Group
        header="Evaluation"
        footer={`Institution limits: ${limits.windowCountMin} – ${limits.windowCountMax} windows · tolerance up to ${limits.toleranceMinutesMax} min.`}
      >
        <Row
          title="Verification windows"
          right={
            <Stepper
              value={rules.windowCount}
              min={limits.windowCountMin}
              max={limits.windowCountMax}
              onChange={(windowCount) => set({ windowCount })}
            />
          }
        />
        <Row
          title="Required windows"
          right={<Stepper value={rules.requiredCount} min={1} max={rules.windowCount} onChange={(requiredCount) => set({ requiredCount })} />}
        />
        <Row
          title="Time tolerance"
          right={
            <Stepper
              value={rules.toleranceMinutes}
              min={0}
              max={limits.toleranceMinutesMax}
              suffix="min"
              onChange={(toleranceMinutes) => set({ toleranceMinutes })}
            />
          }
        />
      </Group>
      <Group header="Evidence sources">
        <Row
          title="Allow additional evidence"
          subtitle="QR code on the classroom display or your screen"
          right={
            <Switch
              value={rules.additionalEvidenceAllowed}
              onValueChange={(additionalEvidenceAllowed) => set({ additionalEvidenceAllowed })}
              accessibilityLabel="Allow additional evidence"
            />
          }
        />
      </Group>
      <Note
        text={`${policy.source === 'COURSE' ? 'This course has its own policy.' : 'This course follows the institution default.'} Changes apply from the next session that has not started. Past sessions keep their policy snapshot.`}
      />
      <View style={layout.buttons}>
        <Button title="Save" onPress={() => void save()} disabled={!changed} busy={busy} />
        {policy.source === 'COURSE' ? (
          <Button title="Use institution default" kind="plain" onPress={() => void revert()} disabled={busy} />
        ) : null}
      </View>
    </>
  );
}
