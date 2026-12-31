import type { ComponentRef, ReactNode, Ref } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { isRtlLocale, RESTART_LINES } from '@/shared/i18n/appLocale';
import type { SupportedLocale } from '@/shared/i18n/locales';
import { cleanFamilyText, type FamilyTextBlock } from '@/shared/welcome/familyText';
import {
  copyrightLine, WELCOME_CARDS, WELCOME_FEATURES, WELCOME_FOOT, WELCOME_LOGIN, WELCOME_MENU, withName, type WelcomeSite, type WelcomeTarget,
} from '@/shared/welcome/welcomePage';
import { Icon, type IconName } from './Icon';
import { labelsFor } from './labels';
import { LanguageSheet } from './LanguageSheet';
import { colors, TAP } from './theme';
import { TreeLogo } from './TreeLogo';

/** Card and list colors of the approved sample. */
const TILE: Record<string, string> = { blog: '#2f6fe4', contact: '#1e293b', photos: '#9333ea', links: '#15924a', calendar: '#c97a06' };

export interface WelcomeScreenProps {
  locale: SupportedLocale;
  siteUrl: string;
  site: WelcomeSite | null;
  /** The site could not be read; the page stands and offers another try. */
  failed: boolean;
  onRetry: () => void;
  onTarget: (target: WelcomeTarget) => void;
  onLink: (href: string) => void;
  busy: boolean;
  /** A login or a page that did not open: shown under the login button. */
  error: string | null;
  year: number;
  /** The list of languages is open. */
  choosing: boolean;
  onChoosing: (open: boolean) => void;
  onLanguage: (locale: SupportedLocale) => void;
  /** The new direction shows only after the person has opened the app again. */
  mustReopen: boolean;
  insets: { top: number; bottom: number };
  scrollRef?: Ref<ComponentRef<typeof ScrollView>>;
}

/** One paragraph. A single link makes the whole paragraph the tap target, several stand below it. */
function FamilyParagraph({ block, onLink }: { block: FamilyTextBlock; onLink: (href: string) => void }) {
  const links = block.parts.filter((part) => part.href);
  const text = (
    <Text style={[styles.family, block.heading && styles.familyHeading]}>
      {block.parts.map((part, i) => (part.href ? <Text key={i} style={styles.link}>{part.text}</Text> : part.text))}
    </Text>
  );
  if (links.length === 0) return text;
  if (links.length === 1) {
    return (
      <Pressable style={styles.linkTarget} accessibilityRole="link" onPress={() => onLink(links[0].href!)}>{text}</Pressable>
    );
  }
  return (
    <View>
      {text}
      {links.map((part, i) => (
        <Pressable key={i} style={styles.linkTarget} accessibilityRole="link" onPress={() => onLink(part.href!)}>
          <Text style={[styles.family, styles.link]}>{part.text.trim()}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Tile({ id, size, children }: { id: string; size: number; children: ReactNode }) {
  return <View style={[styles.tile, { width: size, height: size, backgroundColor: TILE[id] }]}>{children}</View>;
}

/** The first screen of someone who is not logged in. It draws; words, order and targets come from src/shared. */
export function WelcomeScreen(props: WelcomeScreenProps) {
  const { locale, siteUrl, site, failed, busy, error, onTarget, insets } = props;
  const t = labelsFor(locale);
  const blocks = site ? cleanFamilyText(site.aboutFamily, siteUrl, locale) : [];

  return (
    <View style={styles.screen}>
      <View style={[styles.bar, { paddingTop: insets.top + 10 }]}>
        <TreeLogo size={36} />
        <Text style={styles.barName}>{site?.name ?? ''}</Text>
        {/* Not while a login is under way: a change of language may start the app again. */}
        <Pressable
          style={styles.barButton} disabled={busy} accessibilityRole="button" accessibilityLabel={t.changeLanguage} aria-label={t.changeLanguage}
          onPress={() => props.onChoosing(true)}
        >
          <Icon name="language" color={busy ? colors.sage500 : colors.white} />
        </Pressable>
      </View>
      {props.mustReopen ? <Text style={styles.reopen} accessibilityRole="alert">{RESTART_LINES[locale].reopen}</Text> : null}

      <ScrollView ref={props.scrollRef} style={styles.scroll}>
        <View style={styles.hero}>
          <TreeLogo size={132} />
          {site ? <Text style={styles.title} accessibilityRole="header">{withName(t.welcomeToSite, site.name)}</Text> : null}
          {blocks.map((block, i) => <FamilyParagraph key={i} block={block} onLink={props.onLink} />)}
          {!site && !failed ? <ActivityIndicator color={colors.onDark} /> : null}
          {failed ? (
            <Pressable style={styles.retry} accessibilityRole="button" onPress={props.onRetry}>
              <Text style={styles.family}>{t.somethingWentWrong}</Text>
              <Text style={[styles.family, styles.link]}>{t.reloadPage}</Text>
            </Pressable>
          ) : null}
        </View>

        <Pressable style={styles.login} accessibilityRole="button" disabled={busy} onPress={() => onTarget(WELCOME_LOGIN.target)}>
          {busy ? <ActivityIndicator color={colors.sage700} /> : <Text style={styles.loginText}>{t[WELCOME_LOGIN.label]}</Text>}
        </Pressable>
        {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}

        <View style={styles.cards}>
          {WELCOME_CARDS.map((card) => (
            <Pressable key={card.id} style={styles.card} accessibilityRole="link" onPress={() => onTarget(card.target)}>
              <Tile id={card.id} size={56}><Icon name={card.id} color={colors.white} /></Tile>
              <View style={styles.words}>
                <Text style={styles.itemTitle}>{t[card.title]}</Text>
                <Text style={styles.itemText}>{t[card.text]}</Text>
              </View>
              <Icon name={isRtlLocale(locale) ? 'onwardRtl' : 'onward'} color={colors.sage500} />
            </Pressable>
          ))}
        </View>

        <Text style={styles.listTitle} accessibilityRole="header" aria-level={2}>{t.createYourFamilySite}</Text>
        {WELCOME_FEATURES.map((feature) => (
          <View key={feature.id} style={styles.row}>
            <Tile id={feature.id} size={44}><Icon name={feature.id as IconName} color={colors.white} /></Tile>
            <View style={styles.words}>
              <Text style={styles.itemTitle}>{t[feature.title]}</Text>
              <Text style={styles.itemText}>{t[feature.text]}</Text>
            </View>
          </View>
        ))}

        <View style={styles.foot}>
          <View style={styles.footLinks}>
            {WELCOME_FOOT.map((link) => (
              <Pressable key={link.id} style={styles.footLink} accessibilityRole="link" onPress={() => onTarget(link.target)}>
                <Text style={[styles.footText, styles.underlined]}>{t[link.label]}</Text>
              </Pressable>
            ))}
          </View>
          {site ? <Text style={styles.footText}>{copyrightLine(props.year, site.name, t.allRightsReserved)}</Text> : null}
        </View>
      </ScrollView>

      <View style={[styles.menu, { paddingBottom: insets.bottom + 6 }]} accessibilityRole="menubar">
        {WELCOME_MENU.map((entry) => {
          const here = entry.target.kind === 'top';
          return (
            <Pressable key={entry.id} style={styles.menuEntry} accessibilityRole="menuitem" aria-selected={here} onPress={() => onTarget(entry.target)}>
              <View style={[styles.menuIcon, here && styles.menuIconHere]}><Icon name={entry.id} color={here ? colors.sage700 : colors.sage600} /></View>
              <Text style={[styles.menuText, here && styles.menuTextHere]}>{t[entry.label]}</Text>
            </Pressable>
          );
        })}
      </View>

      <LanguageSheet
        open={props.choosing} title={t.changeLanguage} locale={locale} bottomInset={insets.bottom}
        onChoose={props.onLanguage} onClose={() => props.onChoosing(false)}
      />
    </View>
  );
}

// Heights are least heights and no text has a number of lines: words grow with the phone's font size.
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream50 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingBottom: 10, backgroundColor: colors.sage700 },
  barName: { flex: 1, fontSize: 17, fontWeight: '700', color: colors.white },
  barButton: { width: TAP, height: TAP, borderRadius: TAP / 2, alignItems: 'center', justifyContent: 'center' },
  reopen: { paddingHorizontal: 20, paddingVertical: 12, fontSize: 15, lineHeight: 22, fontWeight: '600', textAlign: 'center', color: colors.charcoal, backgroundColor: '#fdf0d5' },
  scroll: { flex: 1 },
  hero: { alignItems: 'center', backgroundColor: colors.sage700, paddingTop: 12, paddingHorizontal: 20, paddingBottom: 60, borderBottomLeftRadius: 32, borderBottomRightRadius: 32 },
  title: { fontSize: 30, lineHeight: 36, fontWeight: '800', textAlign: 'center', color: colors.white, marginTop: 8, marginBottom: 10 },
  family: { maxWidth: 310, fontSize: 17, lineHeight: 25, fontWeight: '500', textAlign: 'center', color: colors.onDark, marginBottom: 4 },
  familyHeading: { fontSize: 19, lineHeight: 27, fontWeight: '600' },
  link: { fontWeight: '700', textDecorationLine: 'underline' },
  linkTarget: { minHeight: TAP, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8 },
  retry: { minHeight: TAP, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8 },
  login: { minHeight: 56, marginTop: -28, marginHorizontal: 20, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white, elevation: 6, boxShadow: '0 6px 20px rgba(44, 62, 54, 0.2)' },
  loginText: { fontSize: 18, fontWeight: '700', textAlign: 'center', color: colors.sage700 },
  error: { marginTop: 12, marginHorizontal: 20, fontSize: 15, textAlign: 'center', color: '#b91c1c' },
  cards: { paddingTop: 24, paddingHorizontal: 16, paddingBottom: 8, gap: 12 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 20, backgroundColor: colors.white, elevation: 2, boxShadow: '0 2px 10px rgba(44, 62, 54, 0.08)' },
  tile: { borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  words: { flex: 1 },
  itemTitle: { fontSize: 17, lineHeight: 23, fontWeight: '700', color: colors.charcoal },
  itemText: { fontSize: 15, lineHeight: 22, color: colors.sage600 },
  listTitle: { marginTop: 20, marginHorizontal: 20, marginBottom: 4, fontSize: 17, lineHeight: 24, fontWeight: '700', color: colors.sage700 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, marginHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.sage100 },
  foot: { alignItems: 'center', paddingTop: 14, paddingHorizontal: 20, paddingBottom: 28 },
  footLinks: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  footLink: { minHeight: TAP, minWidth: TAP, justifyContent: 'center', paddingHorizontal: 8 },
  footText: { fontSize: 13, lineHeight: 19, textAlign: 'center', color: colors.sage600 },
  underlined: { textDecorationLine: 'underline' },
  menu: { flexDirection: 'row', paddingTop: 6, paddingHorizontal: 4, backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.sage100 },
  menuEntry: { flex: 1, minHeight: 54, alignItems: 'center', justifyContent: 'center', gap: 2 },
  menuIcon: { width: 56, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  menuIconHere: { backgroundColor: colors.sage200 },
  menuText: { fontSize: 13, lineHeight: 18, fontWeight: '500', textAlign: 'center', color: colors.sage600 },
  menuTextHere: { fontWeight: '700', color: colors.sage700 },
});
