import { useEffect, useState } from "react"
import { ActivityIndicator, Modal, Text, View } from "react-native"
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context"
import * as Sharing from "expo-sharing"
import { WebView } from "react-native-webview"
import { spacing } from "@swimbuzz/tokens"
import { usePalette } from "@swimbuzz/ui"
import { ToolbarButton } from "./TabToolbar"

type FilePreviewModalProps = {
  open: boolean
  title: string
  url: string
  onClose: () => void
}

export function FilePreviewModal({ open, title, url, onClose }: FilePreviewModalProps) {
  const palette = usePalette()
  const [loading, setLoading] = useState(true)
  // A file made for this device, which can be printed or sent on from here.
  const local = url.startsWith("file:")

  useEffect(() => {
    if (open) setLoading(true)
  }, [open, url])

  return (
    <Modal visible={open} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: palette.bgContainer }}>
          <View
            style={{
              alignItems: "center",
              borderBottomColor: palette.border,
              borderBottomWidth: 1,
              flexDirection: "row",
              gap: spacing.sm,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.xs,
            }}
          >
            <Text numberOfLines={1} style={{ color: palette.text, flex: 1, fontSize: 17, fontWeight: "600" }}>
              {title}
            </Text>
            {local ? (
              <ToolbarButton
                icon="share"
                label="Share"
                variant="header"
                onPress={() => void Sharing.shareAsync(url, { mimeType: "application/pdf", UTI: "com.adobe.pdf" }).catch(() => {})}
              />
            ) : null}
            <ToolbarButton icon="x" label="Close file preview" variant="header" onPress={onClose} />
          </View>
          <View style={{ flex: 1 }}>
            <WebView
              source={{ uri: url }}
              {...(local ? { originWhitelist: ["*"], allowFileAccess: true } : {})}
              onLoadEnd={() => setLoading(false)}
              onError={() => setLoading(false)}
              setSupportMultipleWindows={false}
              style={{ backgroundColor: palette.bgContainer, flex: 1 }}
            />
            {loading ? (
              <View
                pointerEvents="none"
                style={{
                  alignItems: "center",
                  backgroundColor: palette.bgContainer,
                  bottom: 0,
                  justifyContent: "center",
                  left: 0,
                  position: "absolute",
                  right: 0,
                  top: 0,
                }}
              >
                <ActivityIndicator color={palette.primary} />
              </View>
            ) : null}
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  )
}
