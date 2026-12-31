import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { hydrateFromBootstrap, type BootstrapState } from '@/shared/stores/bootstrap';
import { createMobileApi } from '@/mobile/api';
import { loadHome, type HomeData } from '@/mobile/homeCalls';
import { secureTokenStore } from '@/mobile/secureTokenStore';
import { useLanguage } from '@/mobile/LanguageProvider';
import { signOut } from '@/mobile/googleLogin';

type Site = { name?: string };
type Event = { id: string; name?: string; displayName?: string };
type Post = { post?: { id: string; title?: string } ; id?: string; title?: string };
type Picture = { imagesResized?: Record<string, string | undefined>[] };

function list<T>(value: unknown, key: string): T[] {
  const v = (value as Record<string, unknown> | null)?.[key];
  return Array.isArray(v) ? (v as T[]) : [];
}

export default function HomeScreen() {
  const router = useRouter();
  const { locale } = useLanguage();
  const [state, setState] = useState<BootstrapState>({ user: null, member: null, siteInfo: null, readOnly: false });
  const [home, setHome] = useState<HomeData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!(await secureTokenStore.load())) {
      router.replace('/login');
      return;
    }
    const { api } = createMobileApi(() => router.replace('/login'));
    const data = await loadHome(api, locale);
    // The shared store action, fed from the API instead of the web's DOM bootstrap.
    hydrateFromBootstrap((s) => setState((prev) => ({ ...prev, ...s })), {
      user: data.me,
      member: (data.memberInfo as { member?: unknown })?.member ?? null,
      siteInfo: data.site,
    });
    setHome(data);
  }, [router, locale]);

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, [load]);

  if (error) return <View style={styles.center}><Text style={styles.error}>{error}</Text></View>;
  if (!home) return <View style={styles.center}><ActivityIndicator /></View>;

  const site = state.siteInfo as Site | null;
  const events = list<Event>(home.anniversaries, 'events').slice(0, 5);
  const posts = list<Post>(home.blog, 'posts').slice(0, 3);
  const pictures = list<Picture>(home.pictures, 'items')
    .flatMap((item) => item.imagesResized ?? [])
    .map((img) => img['400x400'] ?? img.original)
    .filter((uri): uri is string => !!uri)
    .slice(0, 6);

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text style={styles.siteName}>{site?.name ?? ''}</Text>

      <Text style={styles.section}>אירועים קרובים</Text>
      {events.length === 0 ? <Text style={styles.muted}>אין אירועים קרובים</Text> : events.map((e) => (
        <Text key={e.id} style={styles.item}>{e.displayName ?? e.name ?? ''}</Text>
      ))}

      <Text style={styles.section}>פוסטים אחרונים</Text>
      {posts.map((p, i) => (
        <Text key={p.post?.id ?? p.id ?? String(i)} style={styles.item}>{p.post?.title ?? p.title ?? ''}</Text>
      ))}

      <Text style={styles.section}>תמונות נבחרות</Text>
      <FlatList
        scrollEnabled={false}
        data={pictures}
        numColumns={3}
        keyExtractor={(_, i) => String(i)}
        renderItem={({ item: uri }) => <Image source={{ uri }} style={styles.tile} />}
      />

      <Pressable style={styles.signOut} onPress={() => signOut().then(() => router.replace('/login'))}>
        <Text style={styles.signOutText}>התנתקות</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  screen: { padding: 20, paddingTop: 56, backgroundColor: '#faf9f6' },
  siteName: { fontSize: 26, fontWeight: '700', color: '#2f3b33', marginBottom: 16 },
  section: { fontSize: 18, fontWeight: '600', marginTop: 20, marginBottom: 8, color: '#2f3b33' },
  item: { fontSize: 15, paddingVertical: 4, color: '#374151' },
  muted: { color: '#6b7280' },
  tile: { width: 100, height: 100, margin: 3, borderRadius: 6, backgroundColor: '#e5e7eb' },
  signOut: { marginTop: 32, alignSelf: 'center', padding: 12 },
  signOutText: { color: '#6b7280' },
  error: { color: '#b91c1c', textAlign: 'center' },
});
