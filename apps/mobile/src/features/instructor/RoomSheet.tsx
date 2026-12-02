// UC-07: pick another room for one session, before or during the lecture.
// Rooms come from GET /rooms; the server checks that the room is free.

import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, Group, Row, useColors } from '@/components/ui';
import { describeError } from '@/lib/api/problem';
import { useRooms, type Room } from '@/lib/api/queries';

export function RoomSheet({
  visible,
  current,
  onPick,
  onCancel,
}: {
  visible: boolean;
  current: string;
  onPick: (room: Room) => void;
  onCancel: () => void;
}) {
  const c = useColors();
  const rooms = useRooms(visible);
  const [search, setSearch] = useState('');
  const needle = search.trim().toLocaleLowerCase('tr');
  const list = (rooms.data?.items ?? [])
    .filter((r) => !needle || `${r.name} ${r.building ?? ''}`.toLocaleLowerCase('tr').includes(needle))
    .sort((a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true }));

  const close = () => {
    setSearch('');
    onCancel();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" />
        <View style={[styles.sheet, { backgroundColor: c.background }]}>
          <Text style={[styles.title, { color: c.label }]}>Move to another room</Text>
          <TextInput
            style={[styles.search, { backgroundColor: c.fill, color: c.label }]}
            value={search}
            onChangeText={setSearch}
            placeholder="Search rooms"
            placeholderTextColor={c.secondary}
            autoCorrect={false}
            accessibilityLabel="Search rooms"
          />
          <ScrollView style={{ maxHeight: 360 }} keyboardShouldPersistTaps="handled">
            {rooms.isError ? (
              <Text style={[styles.note, { color: c.secondary }]}>{describeError(rooms.error)}</Text>
            ) : rooms.isPending ? (
              <Text style={[styles.note, { color: c.secondary }]}>Loading rooms…</Text>
            ) : (
              <Group>
                {list.map((r) => (
                  <Row
                    key={r.id}
                    title={r.name}
                    subtitle={[r.building, r.capacity ? `${r.capacity} seats` : null].filter(Boolean).join(' · ') || undefined}
                    chevron={false}
                    disabled={r.name === current}
                    right={r.name === current ? <Text style={{ color: c.blue, fontSize: 17 }}>✓</Text> : undefined}
                    onPress={() => {
                      setSearch('');
                      onPick(r);
                    }}
                  />
                ))}
              </Group>
            )}
          </ScrollView>
          <View style={{ marginHorizontal: 16, marginTop: 12 }}>
            <Button title="Cancel" kind="plain" onPress={close} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 18, paddingBottom: 34 },
  title: { fontSize: 20, fontWeight: '700', marginHorizontal: 20 },
  search: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 16, marginHorizontal: 16, marginTop: 12 },
  note: { textAlign: 'center', marginTop: 24, fontSize: 15 },
});
