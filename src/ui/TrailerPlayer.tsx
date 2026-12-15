import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { IS_WEB } from '@/lib/platform';
import { Linking, Modal, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { WebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Video } from '@/lib/types';
import { Chip } from './components';
import { Text } from './Text';
import { C, S, T } from './theme';

/** Trailers first, then teasers, then anything else (clips, featurettes). */
export function orderVideos(videos: Video[]): Video[] {
  const rank = (v: Video) => (v.type === 'Trailer' ? 0 : v.type === 'Teaser' ? 1 : 2);
  return [...videos].filter((v) => v.site === 'YouTube' && /^[A-Za-z0-9_-]{6,20}$/.test(v.key)).sort((a, b) => rank(a) - rank(b));
}

// YouTube refuses to play inside an app unless the page says where it's hosted, so the player
// page is given our own web address as its origin.
const ORIGIN = 'https://brianjhaase-ai.github.io';

export function playerHtml(key: string): string {
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#000}#p{position:absolute;top:0;left:0;width:100%;height:100%}</style></head>
<body><div id="p"></div>
<script src="https://www.youtube.com/iframe_api"></script>
<script>
function send(m){ if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(m); }
function onYouTubeIframeAPIReady(){
  new YT.Player('p', { width:'100%', height:'100%', videoId:'${key}', host:'https://www.youtube-nocookie.com',
    playerVars:{ playsinline:1, autoplay:1, rel:0, modestbranding:1, origin:'${ORIGIN}' },
    events:{ onReady:function(e){ e.target.playVideo(); send('ready'); }, onError:function(e){ send('error:' + e.data); } } });
}
setTimeout(function(){ if (!window.YT || !window.YT.Player) send('error:load'); }, 12000);
</script></body></html>`;
}

/** Full-screen sheet that plays a title's trailer inside the app, with other videos to pick from. */
export function TrailerPlayer({ title, videos, visible, onClose }: { title: string; videos: Video[]; visible: boolean; onClose: () => void }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const list = orderVideos(videos);
  const [current, setCurrent] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const v = list[Math.min(current, list.length - 1)];
  const openYouTube = () => v && Linking.openURL(`https://www.youtube.com/watch?v=${v.key}`).catch(() => {});
  // The browser version cannot embed the player: open YouTube instead.
  useEffect(() => {
    if (IS_WEB && visible) {
      openYouTube();
      onClose();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: S.pad, paddingVertical: 12 }}>
          <Text style={[T.h3, { flex: 1 }]} numberOfLines={1}>
            {title}
          </Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close trailer">
            <Ionicons name="close" size={26} color={C.text} />
          </Pressable>
        </View>
        <View style={{ width, height: (width * 9) / 16, backgroundColor: '#000' }}>
          {v && visible && !failed ? (
            <WebView
              key={v.key}
              source={{ html: playerHtml(v.key), baseUrl: ORIGIN }}
              style={{ flex: 1, backgroundColor: '#000' }}
              allowsFullscreenVideo
              allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction={false}
              onMessage={(e) => {
                if (e.nativeEvent.data.startsWith('error')) setFailed(e.nativeEvent.data);
              }}
              onError={() => setFailed('error:webview')}
            />
          ) : null}
          {failed ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 }}>
              <Text style={[T.body, { textAlign: 'center', color: C.text }]}>This video can’t play inside the app.</Text>
              <Pressable onPress={openYouTube} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12 }}>
                <Ionicons name="logo-youtube" size={22} color={C.accent} />
                <Text style={{ color: C.accent, fontWeight: '700', marginLeft: 6 }}>Watch on YouTube</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
        <ScrollView contentContainerStyle={{ padding: S.pad }}>
          {v ? <Text style={T.small}>{v.name}</Text> : null}
          {list.length > 1 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
              {list.slice(0, 8).map((x, i) => (
                <Chip
                  key={x.key}
                  label={x.type === 'Trailer' ? `Trailer${list.filter((y) => y.type === 'Trailer').length > 1 ? ` ${list.filter((y) => y.type === 'Trailer').indexOf(x) + 1}` : ''}` : x.type}
                  selected={x.key === v?.key}
                  onPress={() => {
                    setFailed(null);
                    setCurrent(i);
                  }}
                />
              ))}
            </View>
          ) : null}
          <Pressable onPress={openYouTube} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', marginTop: 16 }}>
            <Ionicons name="logo-youtube" size={20} color={C.textDim} />
            <Text style={{ color: C.textDim, fontWeight: '600', marginLeft: 6 }}>Open in YouTube instead</Text>
          </Pressable>
        </ScrollView>
      </View>
    </Modal>
  );
}
