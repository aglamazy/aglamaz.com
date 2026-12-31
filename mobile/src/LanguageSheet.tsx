import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { LANGUAGES } from '@/site-constants/languages';
import type { SupportedLocale } from '@/shared/i18n/locales';
import { colors, TAP } from './theme';

export interface LanguageSheetProps {
  open: boolean;
  title: string;
  locale: SupportedLocale;
  bottomInset: number;
  onChoose: (locale: SupportedLocale) => void;
  onClose: () => void;
}

/** The site's own list of languages, each by its own name. It closes without fading, which would lie over the notice of a restart. */
export function LanguageSheet({ open, title, locale, bottomInset, onChoose, onClose }: LanguageSheetProps) {
  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={onClose}>
      <View style={styles.shade}>
        {/* Beside the sheet: closes it. The phone's back button does the same. */}
        <Pressable style={styles.beside} onPress={onClose} accessible={false} aria-hidden />
        <View style={[styles.sheet, { paddingBottom: bottomInset + 20 }]}>
          <Text style={styles.title} accessibilityRole="header" aria-level={2}>{title}</Text>
          {LANGUAGES.map(({ code, label }) => {
            const chosen = code === locale;
            return (
              <Pressable key={code} style={styles.language} accessibilityRole="button" aria-selected={chosen} onPress={() => (chosen ? onClose() : onChoose(code))}>
                <Text style={[styles.label, chosen && styles.chosen]} accessibilityLanguage={code}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  shade: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(29, 39, 31, 0.5)' },
  beside: { flex: 1 },
  sheet: { paddingTop: 24, paddingHorizontal: 20, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: colors.white },
  title: { fontSize: 19, lineHeight: 27, fontWeight: '700', textAlign: 'center', color: colors.charcoal, marginBottom: 8 },
  language: { minHeight: Math.max(TAP, 52), justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: colors.sage100 },
  label: { fontSize: 17, lineHeight: 25, textAlign: 'center', color: colors.charcoal },
  chosen: { fontWeight: '700', color: colors.sage700 },
});
