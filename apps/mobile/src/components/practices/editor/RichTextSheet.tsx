import { useMemo, useState } from "react"
import { Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import {
  CoreBridge,
  EditorKeyboardAvoidingView,
  PlaceholderBridge,
  RichText,
  TenTapStartKit,
  useBridgeState,
  useEditorBridge,
} from "@10play/tentap-editor"
import { isHtmlEmpty } from "@swimbuzz/shared"
import { radii, spacing, type ColorPalette } from "@swimbuzz/tokens"
import { goldButton, usePalette } from "@swimbuzz/ui"
import { Icon } from "../../Icon"

/**
 * Full-screen rich text editing for a set's workout or the practice's focus — web's
 * RichTextField (TipTap) on a phone: the same B / I / U / bullets, saved as the same HTML.
 * One editor at a time keeps a single WebView alive instead of one per set.
 */
export function RichTextSheet({
  title,
  initialHtml,
  placeholder,
  onDone,
  onClose,
}: {
  title: string
  initialHtml: string
  placeholder: string
  /** Called with the edited HTML ("" when empty). */
  onDone: (html: string) => void
  onClose: () => void
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const insets = useSafeAreaInsets()
  const [closing, setClosing] = useState(false)

  const editor = useEditorBridge({
    autofocus: true,
    avoidIosKeyboard: true,
    initialContent: initialHtml || "",
    bridgeExtensions: [
      ...TenTapStartKit,
      PlaceholderBridge.configureExtension({ placeholder }),
      CoreBridge.configureCSS(editorCss(c)),
    ],
  })
  const state = useBridgeState(editor)

  async function done() {
    if (closing) return
    setClosing(true)
    try {
      const html = await editor.getHTML()
      onDone(isHtmlEmpty(html) ? "" : html)
    } finally {
      onClose()
    }
  }

  const tools = [
    { key: "bold", label: "Bold", glyph: "B", glyphStyle: styles.glyphBold, active: state.isBoldActive, run: () => editor.toggleBold() },
    { key: "italic", label: "Italic", glyph: "I", glyphStyle: styles.glyphItalic, active: state.isItalicActive, run: () => editor.toggleItalic() },
    { key: "underline", label: "Underline", glyph: "U", glyphStyle: styles.glyphUnderline, active: state.isUnderlineActive, run: () => editor.toggleUnderline() },
  ]

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle={Platform.OS === "ios" ? "pageSheet" : "fullScreen"}
      onRequestClose={() => void done()}
    >
      <View style={[styles.screen, Platform.OS !== "ios" && { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Text numberOfLines={1} style={styles.title}>
            {title}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Done"
            onPress={() => void done()}
            style={({ pressed }) => [styles.doneButton, pressed && styles.doneButtonPressed]}
          >
            <Text style={styles.doneText}>Done</Text>
          </Pressable>
        </View>
        <EditorKeyboardAvoidingView style={styles.flex}>
          <View style={styles.flex}>
            <RichText editor={editor} style={styles.webview} />
          </View>
          <View style={[styles.toolbar, { paddingBottom: state.isFocused ? spacing.xs : Math.max(insets.bottom, spacing.xs) }]}>
            {tools.map((tool) => (
              <Pressable
                key={tool.key}
                accessibilityRole="button"
                accessibilityLabel={tool.label}
                accessibilityState={{ selected: tool.active }}
                onPress={tool.run}
                style={({ pressed }) => [
                  styles.tool,
                  tool.active && styles.toolActive,
                  pressed && !tool.active && styles.toolPressed,
                ]}
              >
                <Text style={[styles.glyph, tool.glyphStyle, tool.active && styles.glyphActive]}>
                  {tool.glyph}
                </Text>
              </Pressable>
            ))}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Bulleted list"
              accessibilityState={{ selected: state.isBulletListActive }}
              onPress={() => editor.toggleBulletList()}
              style={({ pressed }) => [
                styles.tool,
                state.isBulletListActive && styles.toolActive,
                pressed && !state.isBulletListActive && styles.toolPressed,
              ]}
            >
              <Icon
                name="list"
                size={18}
                color={state.isBulletListActive ? c.accent : c.textSecondary}
              />
            </Pressable>
            <View style={styles.toolSpacer} />
            {state.isFocused ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Hide keyboard"
                onPress={() => editor.blur()}
                style={({ pressed }) => [styles.tool, pressed && styles.toolPressed]}
              >
                <Icon name="chevronDown" size={18} color={c.textSecondary} />
              </Pressable>
            ) : null}
          </View>
        </EditorKeyboardAvoidingView>
      </View>
    </Modal>
  )
}

/** The WebView's document styles: the app's text colors, size and list spacing. */
function editorCss(c: ColorPalette) {
  return `
    html, body { background: ${c.bgContainer}; }
    * { color: ${c.text}; font-family: -apple-system, system-ui, Roboto, sans-serif; }
    .ProseMirror { font-size: 17px; line-height: 1.45; padding: 4px 16px 24px; min-height: 100%; }
    .ProseMirror p { margin: 0 0 6px; }
    .ProseMirror ul { padding-left: 22px; margin: 0 0 6px; }
    .ProseMirror li p { margin: 0; }
    .ProseMirror p.is-editor-empty:first-child::before {
      color: ${c.textTertiary}; content: attr(data-placeholder); float: left; height: 0; pointer-events: none;
    }
  `
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    screen: { backgroundColor: c.bgContainer, flex: 1 },
    flex: { flex: 1 },
    header: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    title: { color: c.text, flex: 1, fontSize: 17, fontWeight: "700" },
    doneButton: {
      backgroundColor: goldButton(c).backgroundColor,
      borderColor: goldButton(c).borderColor,
      borderRadius: 999,
      borderWidth: 1,
      paddingHorizontal: 16,
      paddingVertical: 7,
    },
    doneButtonPressed: { backgroundColor: goldButton(c).pressed },
    doneText: { color: c.accent, fontSize: 15, fontWeight: "600" },
    webview: { backgroundColor: c.bgContainer, flex: 1 },
    toolbar: {
      alignItems: "center",
      backgroundColor: c.bgContainer,
      borderTopColor: c.borderSecondary,
      borderTopWidth: StyleSheet.hairlineWidth,
      flexDirection: "row",
      gap: 4,
      paddingHorizontal: spacing.sm,
      paddingTop: spacing.xs,
    },
    tool: {
      alignItems: "center",
      borderRadius: radii.md,
      height: 36,
      justifyContent: "center",
      width: 40,
    },
    toolActive: { backgroundColor: c.primaryBg },
    toolPressed: { backgroundColor: c.bgHover },
    toolSpacer: { flex: 1 },
    glyph: { color: c.textSecondary, fontSize: 17 },
    glyphBold: { fontWeight: "800" },
    glyphItalic: { fontStyle: "italic", fontWeight: "600" },
    glyphUnderline: { fontWeight: "600", textDecorationLine: "underline" },
    glyphActive: { color: c.accent },
  })
}
