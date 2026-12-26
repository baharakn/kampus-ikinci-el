import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { Session } from '@supabase/supabase-js';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { supabase } from './src/lib/supabase';
import {
  createListing,
  deleteListing,
  fetchListings,
  markAsSold,
  uploadProfileAvatar,
  type Listing,
} from './src/services/listings';

type ListingWithGallery = Listing & {
  image_urls?: string[] | null;
};

type PriceRangeKey = 'all' | '0-100' | '100-500' | '500-1000' | '1000+';
type StatusFilterKey = 'all' | 'aktif' | 'satildi';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

const CATEGORIES = ['Tümü', 'Kitap', 'Elektronik', 'Kıyafet', 'Eşya', 'Diğer'];
const CREATE_CATEGORIES = ['Kitap', 'Elektronik', 'Kıyafet', 'Eşya', 'Diğer'];

const CAMPUS_SPOTS = [
  'Merkez Kütüphane Önü',
  'Merkezi Yemekhane Önü',
  'Mühendislik Fakültesi',
  'Kongre ve Kültür Merkezi',
  'İnönü Yurtlar Bölgesi',
  'Sağlık Kampüsü Yönü',
];

const COLORS = [
  { name: 'Siyah', hex: '#262238' },
  { name: 'Beyaz', hex: '#F4F2F8' },
  { name: 'Gri', hex: '#9A94AC' },
  { name: 'Lila', hex: '#B99BFF' },
  { name: 'Pembe', hex: '#F29BB8' },
  { name: 'Mavi', hex: '#5CA4F5' },
  { name: 'Lacivert', hex: '#2B4C7E' },
  { name: 'Yeşil', hex: '#4AA87C' },
  { name: 'Kırmızı', hex: '#E05A6D' },
  { name: 'Sarı', hex: '#F0C44B' },
  { name: 'Kahverengi', hex: '#8C6A5D' },
  { name: 'Bej', hex: '#DFCBB8' },
];

const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

const PRICE_RANGES: { key: PriceRangeKey; label: string }[] = [
  { key: 'all', label: 'Tümü' },
  { key: '0-100', label: '0 < 100 ₺' },
  { key: '100-500', label: '100 < 500 ₺' },
  { key: '500-1000', label: '500 < 1000 ₺' },
  { key: '1000+', label: '1000 ₺ <' },
];

type TabKey = 'home' | 'create' | 'mine' | 'messages' | 'profile';

type DmMessage = {
  id: string;
  listing_id: string;
  sender_id: string;
  receiver_id: string;
  body: string;
  created_at: string;
};

type DmThread = {
  key: string;
  listingId: string;
  listingTitle: string;
  otherUserId: string;
  lastBody: string;
  lastAt: string;
};

const PALETTE = {
  bg: '#F7F4FB',
  authBg: '#EFE9F7',
  surface: '#FFFFFF',
  lilacSoft: '#EDE7F8',
  lilacBorder: '#DDD3F0',
  pinkSoft: '#FBEAF0',
  pinkText: '#9C4A6A',
  skySoft: '#E6F1FC',
  skyText: '#2B6CB0',
  earth: '#8C6A5D',
  primary: '#7B61FF',
  primaryDark: '#5B45D6',
  text: '#262238',
  muted: '#6E6882',
  danger: '#D9536F',
};

function encodeMetaDescription(
  desc: string,
  colors: string[],
  size: string | null,
  pickupSpot: string | null
): string {
  const clean = desc.replace(/\[Meta:[^\]]*\]\s*/g, '').trim();
  const parts: string[] = [];
  if (colors.length > 0) parts.push(`Renk=${colors.join(',')}`);
  if (size) parts.push(`Beden=${size}`);
  if (pickupSpot) parts.push(`Teslim=${pickupSpot}`);
  if (!parts.length) return clean;
  return `${clean}${clean ? '\n' : ''}[Meta: ${parts.join(' | ')}]`;
}

function parseMetaFromDescription(desc?: string | null): {
  cleanDescription: string;
  colors: string[];
  size: string | null;
  pickupSpot: string | null;
} {
  const raw = desc ?? '';
  const match = raw.match(/\[Meta:\s*([^\]]*)\]/i);
  const cleanDescription = raw.replace(/\[Meta:[^\]]*\]\s*/g, '').trim();
  if (!match) return { cleanDescription, colors: [], size: null, pickupSpot: null };
  const body = match[1];
  const colorMatch = body.match(/Renk=([^|]+)/i);
  const sizeMatch = body.match(/Beden=([^|]+)/i);
  const spotMatch = body.match(/Teslim=([^|]+)/i);
  const colors = colorMatch
    ? colorMatch[1].split(',').map((c) => c.trim()).filter(Boolean)
    : [];
  const size = sizeMatch ? sizeMatch[1].trim() : null;
  const pickupSpot = spotMatch ? spotMatch[1].trim() : null;
  return { cleanDescription, colors, size, pickupSpot };
}

function parseGalleryFromString(raw?: string | null): string[] {
  if (!raw || !raw.trim()) return [];
  const trimmed = raw.trim();
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.filter((u): u is string => typeof u === 'string' && u.trim().length > 0);
      }
    } catch {}
  }
  return [trimmed];
}

function getListingImages(item: ListingWithGallery | null | undefined): string[] {
  if (!item) return [];
  const list: string[] = [];
  if (Array.isArray(item.image_urls)) {
    for (const u of item.image_urls) {
      if (typeof u === 'string' && u.trim() && !list.includes(u)) list.push(u);
    }
  }
  for (const u of parseGalleryFromString(item.image_url)) {
    if (!list.includes(u)) list.push(u);
  }
  return list;
}

function ListingLocationText({ latitude, longitude }: { latitude: number; longitude: number }) {
  const fallback = `${latitude.toFixed(3)}, ${longitude.toFixed(3)}`;
  const [label, setLabel] = useState<string>(fallback);

  useEffect(() => {
    let active = true;
    Location.reverseGeocodeAsync({ latitude, longitude })
      .then((places) => {
        if (!active) return;
        const place = places[0];
        const city = place?.region || place?.city || '';
        const district = place?.subregion || place?.district || place?.city || '';
        const parts = [city, district].map((p) => p.trim()).filter((p, idx, arr) => p && arr.indexOf(p) === idx);
        if (parts.length > 0) setLabel(parts.join(' / '));
      })
      .catch(() => {});
    return () => { active = false; };
  }, [latitude, longitude]);

  return <Text style={styles.meta}>Konum: {label}</Text>;
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [submittingAuth, setSubmittingAuth] = useState(false);
  const [authSheetVisible, setAuthSheetVisible] = useState(false);

  const [tab, setTab] = useState<TabKey>('home');
  const [selectedCategory, setSelectedCategory] = useState('Tümü');
  const [searchQuery, setSearchQuery] = useState('');

  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [priceRange, setPriceRange] = useState<PriceRangeKey>('all');
  const [budgetMax, setBudgetMax] = useState('');
  const [selectedColors, setSelectedColors] = useState<string[]>([]);
  const [selectedSize, setSelectedSize] = useState<string | null>(null);
  const [selectedSpot, setSelectedSpot] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilterKey>('all');

  const [listings, setListings] = useState<ListingWithGallery[]>([]);
  const [loadingListings, setLoadingListings] = useState(false);
  const [selectedListing, setSelectedListing] = useState<ListingWithGallery | null>(null);

  const [lightboxImages, setLightboxImages] = useState<string[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [lightboxVisible, setLightboxVisible] = useState(false);
  const [reopenListingAfterLightbox, setReopenListingAfterLightbox] = useState<ListingWithGallery | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarDraftUri, setAvatarDraftUri] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState('Kitap');
  const [description, setDescription] = useState('');
  const [draftColors, setDraftColors] = useState<string[]>([]);
  const [draftSize, setDraftSize] = useState<string | null>(null);
  const [draftSpot, setDraftSpot] = useState<string | null>('Merkez Kütüphane Önü');
  const [imageUris, setImageUris] = useState<string[]>([]);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locationLabel, setLocationLabel] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [dmThreads, setDmThreads] = useState<DmThread[]>([]);
  const [dmModalVisible, setDmModalVisible] = useState(false);
  const [dmTarget, setDmTarget] = useState<{
    listingId: string;
    listingTitle: string;
    otherUserId: string;
  } | null>(null);
  const [dmMessages, setDmMessages] = useState<DmMessage[]>([]);
  const [dmInput, setDmInput] = useState('');
  const [sendingDm, setSendingDm] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession) setAuthSheetVisible(false);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session?.user) {
      const meta = session.user.user_metadata ?? {};
      const fallbackName = session.user.email?.split('@')[0] ?? 'Öğrenci';
      setDisplayName(typeof meta.display_name === 'string' && meta.display_name.trim() ? meta.display_name : fallbackName);
      setAvatarUrl(typeof meta.avatar_url === 'string' ? meta.avatar_url : null);
      setAvatarDraftUri(null);
      loadListings(selectedCategory);
    }
  }, [session?.user?.id]);

  useEffect(() => {
    if (session) loadListings(selectedCategory);
  }, [session, selectedCategory]);

  async function loadListings(cat = selectedCategory) {
    setLoadingListings(true);
    try {
      const apiCat = cat === 'Kıyafet' ? 'Tümü' : cat;
      const data = await fetchListings(apiCat);
      setListings(data as ListingWithGallery[]);
    } catch (e: any) {
      Alert.alert('Hata', e?.message ?? 'İlanlar yüklenemedi.');
    } finally {
      setLoadingListings(false);
    }
  }

  function toggleFilterColor(name: string) {
    setSelectedColors((prev) => (prev.includes(name) ? prev.filter((c) => c !== name) : [...prev, name]));
  }

  function toggleDraftColor(name: string) {
    setDraftColors((prev) => (prev.includes(name) ? prev.filter((c) => c !== name) : [...prev, name]));
  }

  function resetFilters() {
    setPriceRange('all');
    setBudgetMax('');
    setSelectedColors([]);
    setSelectedSize(null);
    setSelectedSpot(null);
    setStatusFilter('all');
  }

  function openLightbox(images: string[], startIndex = 0, fromListing?: ListingWithGallery | null) {
    if (!images.length) return;
    if (fromListing) {
      setReopenListingAfterLightbox(fromListing);
      setSelectedListing(null);
    } else {
      setReopenListingAfterLightbox(null);
    }
    setLightboxImages(images);
    setLightboxIndex(Math.max(0, Math.min(startIndex, images.length - 1)));
    setTimeout(() => setLightboxVisible(true), 60);
  }

  function closeLightbox() {
    setLightboxVisible(false);
    if (reopenListingAfterLightbox) {
      const target = reopenListingAfterLightbox;
      setReopenListingAfterLightbox(null);
      setTimeout(() => setSelectedListing(target), 60);
    }
  }

  async function handleAuth() {
    if (!email.trim() || !password.trim()) {
      Alert.alert('Eksik bilgi', 'E-posta ve şifre gir.');
      return;
    }
    setSubmittingAuth(true);
    try {
      if (isSignUp) {
        const { error } = await supabase.auth.signUp({ email: email.trim(), password });
        if (error) throw error;
        Alert.alert('Kayıt başarılı', 'E-posta doğrulaması açıksa onaylayıp giriş yap.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      }
    } catch (e: any) {
      Alert.alert('Giriş hatası', e?.message ?? 'İşlem başarısız.');
    } finally {
      setSubmittingAuth(false);
    }
  }

  
  async function requestMediaPermission(source: 'camera' | 'gallery') {
  if (Platform.OS === 'web') {
    return true;
  }

  const perm = source === 'camera'
    ? await ImagePicker.requestCameraPermissionsAsync()
    : await ImagePicker.requestMediaLibraryPermissionsAsync();

  if (!perm.granted) {
    Alert.alert('Erişim izni gerekli', 'İzin vermelisin.', [
      { text: 'Tamam', style: 'cancel' },
      { text: 'Ayarları Aç', onPress: () => Linking.openSettings() },
    ]);
    return false;
  }

  return true;
}

  async function pickFromGallery() {
    const ok = await requestMediaPermission('gallery');
    if (!ok) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 8,
      quality: 0.55,
      base64: true,
    });
    if (!res.canceled && res.assets?.length) {
      const added = res.assets
        .map((asset) => (asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : asset.uri))
        .filter(Boolean);
      setImageUris((prev) => [...prev, ...added].slice(0, 8));
    }
  }

  async function takePhoto() {
    const ok = await requestMediaPermission('camera');
    if (!ok) return;
    const res = await ImagePicker.launchCameraAsync({ quality: 0.7 });
    if (!res.canceled && res.assets[0]?.uri) {
      setImageUris((prev) => [...prev, res.assets[0].uri].slice(0, 8));
    }
  }

  function removeDraftImage(index: number) {
    setImageUris((prev) => prev.filter((_, i) => i !== index));
  }

  async function fetchLocation() {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('İzin gerekli', 'Konum izni verilmeden konum alınamaz.');
      return;
    }
    const loc = await Location.getCurrentPositionAsync({});
    const { latitude, longitude } = loc.coords;
    setCoords({ lat: latitude, lng: longitude });
    try {
      const places = await Location.reverseGeocodeAsync({ latitude, longitude });
      const place = places[0];
      const parts = [place?.region || place?.city || '', place?.subregion || place?.district || '', place?.street || place?.name || '']
        .map((p) => p.trim())
        .filter((p, idx, arr) => p && arr.indexOf(p) === idx);
      const formatted = parts.length > 0 ? parts.join(' / ') : `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
      setLocationLabel(formatted);
      Alert.alert('Konum alındı', formatted);
    } catch {
      const fallback = `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
      setLocationLabel(fallback);
      Alert.alert('Konum alındı', fallback);
    }
  }

  async function pickAvatarFromGallery() {
    const ok = await requestMediaPermission('gallery');
    if (!ok) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.6,
      base64: true,
    });
    if (!res.canceled && res.assets[0]) {
      const asset = res.assets[0];
      setAvatarDraftUri(asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : asset.uri);
    }
  }

  async function takeAvatarPhoto() {
    const ok = await requestMediaPermission('camera');
    if (!ok) return;
    const res = await ImagePicker.launchCameraAsync({ quality: 0.5 });
    if (!res.canceled && res.assets[0]) setAvatarDraftUri(res.assets[0].uri);
  }

  
  function openAvatarPickerMenu() {
  if (Platform.OS === 'web') {
    void pickAvatarFromGallery();
    return;
  }

  Alert.alert('Profil Fotoğrafı Ekle', 'Bir kaynak seç:', [
    { text: 'Galeriden Seç', onPress: () => void pickAvatarFromGallery() },
    { text: 'Kamera ile Çek', onPress: () => void takeAvatarPhoto() },
    { text: 'İptal', style: 'cancel' },
  ]);
}

  async function handleSaveProfile() {
    if (!session) return;
    const cleanName = displayName.trim();
    if (!cleanName) {
      Alert.alert('Eksik bilgi', 'Lütfen bir kullanıcı ismi gir.');
      return;
    }
    setSavingProfile(true);
    try {
      let nextAvatar = avatarUrl;
      if (avatarDraftUri) nextAvatar = await uploadProfileAvatar(avatarDraftUri, session.user.id);
      const { data, error } = await supabase.auth.updateUser({ data: { display_name: cleanName, avatar_url: nextAvatar } });
      if (error) throw error;
      if (data.session) setSession(data.session);
      setDisplayName(cleanName);
      setAvatarUrl(nextAvatar);
      setAvatarDraftUri(null);
      Alert.alert('Kaydedildi', 'Profil bilgilerin güncellendi.');
    } catch (e: any) {
      Alert.alert('Hata', e?.message ?? 'Profil güncellenemedi.');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleCreateListing() {
    const numericPrice = Number(price.replace(',', '.'));
    if (!title.trim() || Number.isNaN(numericPrice) || numericPrice < 0) {
      Alert.alert('Eksik bilgi', 'Geçerli bir başlık ve fiyat gir.');
      return;
    }
    setCreating(true);
    try {
      const encodedDesc = encodeMetaDescription(description.trim(), draftColors, category === 'Kıyafet' ? draftSize : null, draftSpot);
      const created = (await createListing({
        title: title.trim(),
        price: numericPrice,
        category,
        description: encodedDesc,
        imageUri: imageUris[0] ?? null,
        latitude: coords?.lat ?? null,
        longitude: coords?.lng ?? null,
      })) as ListingWithGallery | undefined;

      if (created?.id && imageUris.length > 0) {
        const uploadedUrls = [...parseGalleryFromString(created.image_url)];
        for (let i = uploadedUrls.length > 0 ? 1 : 0; i < imageUris.length; i++) {
          const url = await uploadProfileAvatar(imageUris[i], `${session?.user.id ?? 'listing'}_${created.id}_${i}`);
          if (url && !uploadedUrls.includes(url)) uploadedUrls.push(url);
        }
        if (uploadedUrls.length > 1) {
          const { error: colErr } = await supabase.from('listings').update({ image_urls: uploadedUrls }).eq('id', created.id);
          if (colErr) await supabase.from('listings').update({ image_url: JSON.stringify(uploadedUrls) }).eq('id', created.id);
        }
      }

      setTitle('');
      setPrice('');
      setDescription('');
      setDraftColors([]);
      setDraftSize(null);
      setDraftSpot('Merkez Kütüphane Önü');
      setImageUris([]);
      setCoords(null);
      setLocationLabel(null);
      setTab('home');
      await loadListings('Tümü');
      setSelectedCategory('Tümü');
      Alert.alert('Başarılı', 'İlan yayınlandı.');
    } catch (e: any) {
      Alert.alert('Hata', e?.message ?? 'İlan eklenemedi.');
    } finally {
      setCreating(false);
    }
  }

    async function loadDmThreads(userId: string) {
    const { data, error } = await supabase
      .from('messages')
      .select('id, listing_id, sender_id, receiver_id, body, created_at')
      .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
      .order('created_at', { ascending: false });

    if (error || !data) return;

    const titleMap = new Map<string, string>();
    for (const item of listings) {
      titleMap.set(item.id, item.title);
    }

    const map = new Map<string, DmThread>();
    for (const row of data as DmMessage[]) {
      const otherUserId = row.sender_id === userId ? row.receiver_id : row.sender_id;
      const key = `${row.listing_id}__${otherUserId}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          listingId: row.listing_id,
          listingTitle: titleMap.get(row.listing_id) ?? 'Kampüs İlanı',
          otherUserId,
          lastBody: row.body,
          lastAt: row.created_at,
        });
      }
    }
    setDmThreads(Array.from(map.values()));
  }

  async function openDmChat(listingId: string, listingTitle: string, otherUserId: string) {
    if (!session) return;
    if (otherUserId === session.user.id) {
      Alert.alert('Bilgi', 'Kendi ilanına mesaj gönderemezsin.');
      return;
    }
    setSelectedListing(null);
    setDmTarget({ listingId, listingTitle, otherUserId });
    setDmModalVisible(true);

    const { data, error } = await supabase
      .from('messages')
      .select('id, listing_id, sender_id, receiver_id, body, created_at')
      .eq('listing_id', listingId)
      .or(
        `and(sender_id.eq.${session.user.id},receiver_id.eq.${otherUserId}),and(sender_id.eq.${otherUserId},receiver_id.eq.${session.user.id})`
      )
      .order('created_at', { ascending: true });

    if (!error && data) {
      setDmMessages(data as DmMessage[]);
    }
  }

  async function handleSendDm() {
    if (!session || !dmTarget || !dmInput.trim()) return;
    setSendingDm(true);
    try {
      const text = dmInput.trim();
      const { data, error } = await supabase
        .from('messages')
        .insert({
          listing_id: dmTarget.listingId,
          sender_id: session.user.id,
          receiver_id: dmTarget.otherUserId,
          body: text,
        })
        .select('id, listing_id, sender_id, receiver_id, body, created_at')
        .single();

      if (error) throw error;
      if (data) {
        setDmMessages((prev) => [...prev, data as DmMessage]);
      }
      setDmInput('');
      await loadDmThreads(session.user.id);
    } catch (e: any) {
      Alert.alert('Hata', e?.message ?? 'Mesaj gönderilemedi.');
    } finally {
      setSendingDm(false);
    }
  }

  async function handleMarkSold(id: string) {
    try {
      await markAsSold(id);
      setSelectedListing(null);
      await loadListings();
    } catch (e: any) {
      Alert.alert('Hata', e?.message ?? 'Güncellenemedi.');
    }
  }

  async function handleDelete(id: string) {
    try {
      await deleteListing(id);
      setSelectedListing(null);
      await loadListings();
    } catch (e: any) {
      Alert.alert('Hata', e?.message ?? 'Silinemedi.');
    }
  }

  if (authLoading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color={PALETTE.primary} />
      </SafeAreaView>
    );
  }

  if (!session) {
    return (
      <View style={styles.welcomeScreen}>
        <StatusBar barStyle="dark-content" backgroundColor="#EADFF8" />
        <View style={styles.blobTopLeft} />
        <View style={styles.blobTopRight} />
        <SafeAreaView style={styles.welcomeInner}>
          <View style={styles.uniHeader}>
            <View style={styles.uniLogoCircle}>
              <Text style={styles.uniLogoText}>|||</Text>
            </View>
            <View style={styles.uniDivider} />
            <View>
              <Text style={styles.uniName}>İNÖNÜ</Text>
              <Text style={styles.uniSub}>ÜNİVERSİTESİ</Text>
            </View>
          </View>

          <View style={styles.heroBox}>
            <View style={styles.heroIconsRow}>
              <View style={styles.toteMock}>
                <Text style={styles.toteFace}>☺</Text>
              </View>
              <Text style={styles.sparkle}>✦</Text>
              <Text style={styles.hangerMock}>⌓</Text>
            </View>
            <Text style={styles.heroTitle}>Kampüs{'\n'}İkinci El</Text>
            <Text style={styles.heroScript}>Al, Sat, Paylaş</Text>
          </View>

          <View style={styles.campusScene}>
            <View style={styles.signpostColumn}>
              <View style={styles.signBoard}>
                <Text style={styles.signText}>İkinci El Ürünler</Text>
              </View>
              <View style={[styles.signBoard, styles.signBoardMid]}>
                <Text style={styles.signText}>Kampüste Güvenli Alışveriş</Text>
              </View>
              <View style={styles.signBoard}>
                <Text style={styles.signText}>Daha Sürdürülebilir Bir Kampüs</Text>
              </View>
            </View>

            <View style={styles.buildingMock}>
              <View style={styles.clockCircle}>
                <Text style={styles.clockText}>🕒</Text>
              </View>
              <View style={styles.buildingDoor} />
            </View>
          </View>

          <View style={styles.welcomeActions}>
            <TouchableOpacity
              style={styles.welcomePrimaryBtn}
              onPress={() => {
                setIsSignUp(false);
                setAuthSheetVisible(true);
              }}
            >
              <Text style={styles.welcomePrimaryText}>Giriş Yap</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.welcomeSecondaryBtn}
              onPress={() => {
                setIsSignUp(true);
                setAuthSheetVisible(true);
              }}
            >
              <Text style={styles.welcomeSecondaryText}>Kayıt Ol</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>

        <Modal visible={authSheetVisible} animationType="slide" transparent>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBackdrop}>
            <View style={styles.authSheetCard}>
              <View style={styles.rowBetween}>
                <View>
                  <Text style={styles.headerNoPad}>{isSignUp ? 'Öğrenci Kaydı' : 'Giriş Yap'}</Text>
                  <Text style={styles.headerSub}>İnönü Üniversitesi İkinci El</Text>
                </View>
                <TouchableOpacity onPress={() => setAuthSheetVisible(false)}>
                  <Text style={styles.linkText}>Kapat</Text>
                </TouchableOpacity>
              </View>
              <TextInput
                style={[styles.input, { marginTop: 14 }]}
                placeholder="E-posta (ogr.inonu.edu.tr)"
                placeholderTextColor={PALETTE.muted}
                autoCapitalize="none"
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
              />
              <TextInput
                style={styles.input}
                placeholder="Şifre (en az 6 karakter)"
                placeholderTextColor={PALETTE.muted}
                secureTextEntry
                value={password}
                onChangeText={setPassword}
              />
              <TouchableOpacity style={styles.primaryBtn} onPress={handleAuth} disabled={submittingAuth}>
                <Text style={styles.primaryBtnText}>
                  {submittingAuth ? 'Bekleniyor...' : isSignUp ? 'Kayıt Ol' : 'Giriş Yap'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setIsSignUp(!isSignUp)} style={{ marginTop: 14 }}>
                <Text style={styles.linkText}>
                  {isSignUp ? 'Zaten hesabın var mı? Giriş yap' : 'Hesabın yok mu? Kayıt ol'}
                </Text>
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      </View>
    );
  }

  const myListings = listings.filter((item) => item.user_id === session.user.id);
  const activeAvatarUri = avatarDraftUri ?? avatarUrl;
  const normalizedQuery = searchQuery.trim().toLocaleLowerCase('tr-TR');
  const parsedBudget = Number(budgetMax.replace(',', '.'));
  const hasBudget = budgetMax.trim().length > 0 && !Number.isNaN(parsedBudget) && parsedBudget >= 0;

  const activeFilterCount =
    (priceRange !== 'all' ? 1 : 0) +
    (hasBudget ? 1 : 0) +
    (selectedColors.length > 0 ? 1 : 0) +
    (selectedSize ? 1 : 0) +
    (selectedSpot ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0);

  const filteredListings = listings.filter((item) => {
    const matchesCategory = selectedCategory === 'Tümü' || item.category === selectedCategory;
    const matchesQuery = !normalizedQuery || item.title.toLocaleLowerCase('tr-TR').includes(normalizedQuery);
    const matchesStatus = statusFilter === 'all' || item.status === statusFilter;
    const p = Number(item.price);
    let matchesPrice = true;
    if (hasBudget) matchesPrice = p <= parsedBudget;
    else if (priceRange === '0-100') matchesPrice = p > 0 && p < 100;
    else if (priceRange === '100-500') matchesPrice = p >= 100 && p < 500;
    else if (priceRange === '500-1000') matchesPrice = p >= 500 && p < 1000;
    else if (priceRange === '1000+') matchesPrice = p >= 1000;
    const meta = parseMetaFromDescription(item.description);
    const matchesColor = selectedColors.length === 0 || meta.colors.some((c) => selectedColors.includes(c));
    const matchesSize = !selectedSize || (item.category === 'Kıyafet' && meta.size === selectedSize);
    const matchesSpot = !selectedSpot || meta.pickupSpot === selectedSpot;
    return matchesCategory && matchesQuery && matchesStatus && matchesPrice && matchesColor && matchesSize && matchesSpot;
  });

  const selectedImages = getListingImages(selectedListing);
  const selectedMeta = parseMetaFromDescription(selectedListing?.description);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={PALETTE.bg} />
      <View style={styles.contentArea}>
        {tab === 'home' && (
          <View style={styles.flex}>
            <View style={styles.headerWrap}>
              <Text style={styles.header}>İlanlar</Text>
              <Text style={styles.headerSub}>
                {filteredListings.length} kayıt listeleniyor
                {selectedSpot ? ` • ${selectedSpot}` : ''}
                {hasBudget ? ` • < ${parsedBudget} ₺` : ''}
                {selectedColors.length > 0 ? ` • ${selectedColors.length} renk` : ''}
              </Text>
            </View>
            <View style={styles.searchWrap}>
              <TextInput
                style={styles.searchInput}
                placeholder="İlan başlığında ara..."
                placeholderTextColor={PALETTE.muted}
                value={searchQuery}
                onChangeText={setSearchQuery}
                autoCorrect={false}
                clearButtonMode="while-editing"
              />
              <TouchableOpacity
                style={[styles.filterBtn, activeFilterCount > 0 && styles.filterBtnActive]}
                onPress={() => setFilterModalVisible(true)}
              >
                <Text style={[styles.filterBtnText, activeFilterCount > 0 && styles.filterBtnTextActive]}>
                  Filtrele{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                </Text>
              </TouchableOpacity>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catRow} contentContainerStyle={styles.catRowContent}>
              {CATEGORIES.map((cat) => (
                <TouchableOpacity key={cat} onPress={() => setSelectedCategory(cat)} style={[styles.catChip, selectedCategory === cat && styles.catChipActive]}>
                  <Text numberOfLines={1} style={[styles.catText, selectedCategory === cat && styles.catTextActive]}>{cat}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            {loadingListings ? (
              <ActivityIndicator style={{ marginTop: 32 }} color={PALETTE.primary} />
            ) : (
              <FlatList
                data={filteredListings}
                keyExtractor={(item) => item.id}
                contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 24 }}
                ListEmptyComponent={
                  <View style={styles.emptyCard}>
                    <Text style={styles.emptyTitle}>Filtrelere uygun ilan bulunamadı</Text>
                    <Text style={styles.emptySub}>Filtrele butonundan teslim noktası, fiyat veya renk ayarını değiştirebilirsin.</Text>
                  </View>
                }
                renderItem={({ item }) => {
                  const imgs = getListingImages(item);
                  const meta = parseMetaFromDescription(item.description);
                  return (
                    <TouchableOpacity style={styles.card} onPress={() => setSelectedListing(item)}>
                      {imgs.length > 0 ? (
                        <View>
                          <Image source={{ uri: imgs[0] }} style={styles.cardImage} />
                          {imgs.length > 1 && (
                            <View style={styles.photoCountBadge}>
                              <Text style={styles.photoCountText}>+{imgs.length - 1} foto</Text>
                            </View>
                          )}
                        </View>
                      ) : (
                        <View style={[styles.cardImage, styles.placeholder]}>
                          <Text style={{ color: PALETTE.muted }}>Görsel yok</Text>
                        </View>
                      )}
                      <View style={styles.cardBody}>
                        <View style={styles.rowBetween}>
                          <Text style={styles.cardTitle} numberOfLines={1}>{item.title}</Text>
                          <Text style={[styles.badge, item.status === 'satildi' ? styles.badgeSold : styles.badgeCategory]}>
                            {item.status === 'satildi' ? 'Satıldı' : item.category}
                          </Text>
                        </View>
                        <Text style={styles.price}>{item.price} ₺</Text>
                        {meta.pickupSpot && <Text style={styles.spotTag}>Teslim: {meta.pickupSpot}</Text>}
                        {(meta.colors.length > 0 || meta.size) && (
                          <Text style={styles.meta}>
                            {meta.colors.length > 0 ? `Renk: ${meta.colors.join(', ')}` : ''}
                            {meta.colors.length > 0 && meta.size ? ' • ' : ''}
                            {meta.size ? `Beden: ${meta.size}` : ''}
                          </Text>
                        )}
                        {item.latitude != null && item.longitude != null && (
                          <ListingLocationText latitude={item.latitude} longitude={item.longitude} />
                        )}
                      </View>
                    </TouchableOpacity>
                  );
                }}
              />
            )}
          </View>
        )}

        {tab === 'create' && (
          <ScrollView style={styles.flex} contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
            <View style={styles.headerWrapNoPad}>
              <Text style={styles.headerNoPad}>Yeni İlan</Text>
              <Text style={styles.headerSub}>Fotoğraf, kategori, teslim noktası ve konum ekle</Text>
            </View>
            <View style={styles.sectionCard}>
              <TextInput style={styles.input} placeholder="Başlık" placeholderTextColor={PALETTE.muted} value={title} onChangeText={setTitle} />
              <TextInput style={styles.input} placeholder="Fiyat (₺)" placeholderTextColor={PALETTE.muted} keyboardType="numeric" value={price} onChangeText={setPrice} />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catRowInline} contentContainerStyle={{ gap: 8 }}>
                {CREATE_CATEGORIES.map((cat) => (
                  <TouchableOpacity key={cat} onPress={() => { setCategory(cat); if (cat !== 'Kıyafet') setDraftSize(null); }} style={[styles.catChip, category === cat && styles.catChipActive]}>
                    <Text numberOfLines={1} style={[styles.catText, category === cat && styles.catTextActive]}>{cat}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <View style={{ marginTop: 12 }}>
                <Text style={styles.fieldLabel}>Kampüs İçi Teslim Noktası</Text>
                <View style={styles.wrapChips}>
                  {CAMPUS_SPOTS.map((spot) => {
                    const active = draftSpot === spot;
                    return (
                      <TouchableOpacity key={spot} onPress={() => setDraftSpot(active ? null : spot)} style={[styles.sizeChip, active && styles.sizeChipActive]}>
                        <Text style={[styles.sizeChipText, active && styles.sizeChipTextActive]}>{spot}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
              {category === 'Kıyafet' && (
                <View style={{ marginTop: 12 }}>
                  <Text style={styles.fieldLabel}>Beden</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {SIZES.map((sz) => {
                      const active = draftSize === sz;
                      return (
                        <TouchableOpacity key={sz} onPress={() => setDraftSize(active ? null : sz)} style={[styles.sizeChip, active && styles.sizeChipActive]}>
                          <Text style={[styles.sizeChipText, active && styles.sizeChipTextActive]}>{sz}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>
              )}
              <View style={{ marginTop: 12 }}>
                <Text style={styles.fieldLabel}>Renk</Text>
                <View style={styles.colorGrid}>
                  {COLORS.map((c) => {
                    const checked = draftColors.includes(c.name);
                    return (
                      <TouchableOpacity key={c.name} style={[styles.checkboxRow, checked && styles.checkboxRowActive]} onPress={() => toggleDraftColor(c.name)}>
                        <View style={[styles.checkboxBox, checked && { backgroundColor: PALETTE.primary, borderColor: PALETTE.primary }]}>
                          {checked && <Text style={styles.checkboxTick}>✓</Text>}
                        </View>
                        <View style={[styles.colorDot, { backgroundColor: c.hex }]} />
                        <Text style={styles.checkboxLabel}>{c.name}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
              <TextInput style={[styles.input, { height: 90, textAlignVertical: 'top', marginTop: 12 }]} placeholder="Açıklama" placeholderTextColor={PALETTE.muted} multiline value={description} onChangeText={setDescription} />
            </View>
            <View style={styles.actionRow}>
              <TouchableOpacity style={styles.secondaryBtn} onPress={takePhoto}><Text style={styles.secondaryBtnText}>Kamera</Text></TouchableOpacity>
              <TouchableOpacity style={styles.secondaryBtn} onPress={pickFromGallery}><Text style={styles.secondaryBtnText}>Galeriden Seç</Text></TouchableOpacity>
              <TouchableOpacity style={styles.skyBtn} onPress={fetchLocation}><Text style={styles.skyBtnText}>Konum Al</Text></TouchableOpacity>
            </View>
            {imageUris.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 6 }}>
                {imageUris.map((uri, idx) => (
                  <View key={`${idx}`} style={styles.draftThumbWrap}>
                    <TouchableOpacity onPress={() => openLightbox(imageUris, idx)}>
                      <Image source={{ uri }} style={styles.draftThumb} />
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.removeThumbBtn} onPress={() => removeDraftImage(idx)}>
                      <Text style={styles.removeThumbText}>×</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </ScrollView>
            )}
            {locationLabel && <Text style={styles.meta}>Seçili konum: {locationLabel}</Text>}
            <TouchableOpacity style={styles.primaryBtn} onPress={handleCreateListing} disabled={creating}>
              <Text style={styles.primaryBtnText}>{creating ? 'Yükleniyor...' : 'İlanı Yayınla'}</Text>
            </TouchableOpacity>
          </ScrollView>
        )}

        {tab === 'mine' && (
          <View style={styles.flex}>
            <View style={styles.headerWrap}><Text style={styles.header}>İlanlarım ({myListings.length})</Text></View>
            <FlatList
              data={myListings}
              keyExtractor={(item) => item.id}
              contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 24 }}
              ListEmptyComponent={<View style={styles.emptyCard}><Text style={styles.emptyTitle}>Henüz ilan eklemedin</Text></View>}
              renderItem={({ item }) => (
                <View style={styles.card}>
                  <View style={styles.cardBody}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.cardTitle}>{item.title}</Text>
                      <Text style={[styles.badge, item.status === 'satildi' ? styles.badgeSold : styles.badgeCategory]}>
                        {item.status === 'satildi' ? 'Satıldı' : 'Aktif'}
                      </Text>
                    </View>
                    <Text style={styles.price}>{item.price} ₺</Text>
                    <View style={[styles.actionRow, { marginTop: 10, marginBottom: 0 }]}>
                      {item.status !== 'satildi' && (
                        <TouchableOpacity style={styles.smallBtn} onPress={() => handleMarkSold(item.id)}>
                          <Text style={styles.smallBtnText}>Satıldı İşaretle</Text>
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity style={[styles.smallBtn, { backgroundColor: PALETTE.danger }]} onPress={() => handleDelete(item.id)}>
                        <Text style={styles.smallBtnText}>Sil</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              )}
            />
          </View>
        )}

                {tab === 'messages' && (
          <View style={styles.flex}>
            <View style={styles.headerWrap}>
              <Text style={styles.header}>Mesajlar</Text>
              <Text style={styles.headerSub}>İlan sohbetlerin</Text>
            </View>
            <FlatList
              data={dmThreads}
              keyExtractor={(t) => t.key}
              contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: 24 }}
              ListEmptyComponent={
                <View style={styles.emptyCard}>
                  <Text style={styles.emptyTitle}>Henüz mesajın yok</Text>
                  <Text style={styles.emptySub}>Bir ilana girip Satıcıya Mesaj Gönder butonuna bas.</Text>
                </View>
              }
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.card}
                  onPress={() => void openDmChat(item.listingId, item.listingTitle, item.otherUserId)}
                >
                  <View style={styles.cardBody}>
                    <Text style={styles.cardTitle} numberOfLines={1}>{item.listingTitle}</Text>
                    <Text style={styles.meta} numberOfLines={1}>{item.lastBody}</Text>
                  </View>
                </TouchableOpacity>
              )}
            />
          </View>
        )}

        {tab === 'profile' && (
          <ScrollView style={styles.flex} contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
            <View style={styles.headerWrapNoPad}>
              <Text style={styles.headerNoPad}>Profil</Text>
              <Text style={styles.headerSub}>Kullanıcı ismin ve profil fotoğrafın</Text>
            </View>
            <View style={styles.card}>
              <View style={styles.cardBody}>
                <View style={styles.avatarRow}>
                  {activeAvatarUri ? (
                    <Image source={{ uri: activeAvatarUri }} style={styles.avatarImage} />
                  ) : (
                    <View style={[styles.avatarImage, styles.avatarPlaceholder]}>
                      <Text style={styles.avatarInitials}>{(displayName || 'Ö').slice(0, 1).toUpperCase()}</Text>
                    </View>
                  )}
                  <View style={styles.flex}>
                    <Text style={styles.cardTitle}>{displayName || 'Öğrenci'}</Text>
                    <Text style={styles.meta}>{session.user.email}</Text>
                    <View style={styles.statPill}><Text style={styles.statPillText}>Toplam ilanım: {myListings.length}</Text></View>
                  </View>
                </View>
                <Text style={styles.fieldLabel}>Kullanıcı İsmi</Text>
                <TextInput style={styles.input} placeholder="Kullanıcı ismin" placeholderTextColor={PALETTE.muted} value={displayName} onChangeText={setDisplayName} />
                <TouchableOpacity style={styles.avatarPickerBtn} onPress={openAvatarPickerMenu}>
                  <Text style={styles.avatarPickerBtnText}>Profil Fotoğrafı Ekle</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveProfile} disabled={savingProfile}>
                  <Text style={styles.primaryBtnText}>{savingProfile ? 'Kaydediliyor...' : 'Profili Kaydet'}</Text>
                </TouchableOpacity>
              </View>
            </View>
            <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: PALETTE.danger, marginTop: 14 }]} onPress={() => supabase.auth.signOut()}>
              <Text style={styles.primaryBtnText}>Çıkış Yap</Text>
            </TouchableOpacity>
          </ScrollView>
        )}
      </View>

      <Modal visible={filterModalVisible} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.filterSheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.headerNoPad}>Filtrele</Text>
              <TouchableOpacity onPress={resetFilters}><Text style={styles.linkText}>Sıfırla</Text></TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: SCREEN_HEIGHT * 0.68, marginTop: 12 }} showsVerticalScrollIndicator={false}>
              <Text style={styles.filterSectionTitle}>Kampüs İçi Teslim Noktası</Text>
              <View style={styles.wrapChips}>
                {CAMPUS_SPOTS.map((spot) => {
                  const active = selectedSpot === spot;
                  return (
                    <TouchableOpacity key={spot} onPress={() => setSelectedSpot(active ? null : spot)} style={[styles.sizeChip, active && styles.sizeChipActive]}>
                      <Text style={[styles.sizeChipText, active && styles.sizeChipTextActive]}>{spot}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={styles.filterSectionTitle}>Fiyat Aralığı</Text>
              <View style={styles.wrapChips}>
                {PRICE_RANGES.map((r) => {
                  const active = priceRange === r.key && !hasBudget;
                  return (
                    <TouchableOpacity key={r.key} onPress={() => { setBudgetMax(''); setPriceRange(r.key); }} style={[styles.sizeChip, active && styles.sizeChipActive]}>
                      <Text style={[styles.sizeChipText, active && styles.sizeChipTextActive]}>{r.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={styles.filterSectionTitle}>Kendi Bütçen</Text>
              <TextInput style={styles.input} placeholder="Maksimum bütçe (₺)" placeholderTextColor={PALETTE.muted} keyboardType="numeric" value={budgetMax} onChangeText={(txt) => { setBudgetMax(txt); if (txt.trim().length > 0) setPriceRange('all'); }} />
              <Text style={styles.filterSectionTitle}>Renk</Text>
              <View style={styles.colorGrid}>
                {COLORS.map((c) => {
                  const checked = selectedColors.includes(c.name);
                  return (
                    <TouchableOpacity key={c.name} style={[styles.checkboxRow, checked && styles.checkboxRowActive]} onPress={() => toggleFilterColor(c.name)}>
                      <View style={[styles.checkboxBox, checked && { backgroundColor: PALETTE.primary, borderColor: PALETTE.primary }]}>
                        {checked && <Text style={styles.checkboxTick}>✓</Text>}
                      </View>
                      <View style={[styles.colorDot, { backgroundColor: c.hex }]} />
                      <Text style={styles.checkboxLabel}>{c.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              {selectedCategory === 'Kıyafet' && (
                <>
                  <Text style={styles.filterSectionTitle}>Beden</Text>
                  <View style={styles.wrapChips}>
                    {SIZES.map((sz) => {
                      const active = selectedSize === sz;
                      return (
                        <TouchableOpacity key={sz} onPress={() => setSelectedSize(active ? null : sz)} style={[styles.sizeChip, active && styles.sizeChipActive]}>
                          <Text style={[styles.sizeChipText, active && styles.sizeChipTextActive]}>{sz}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </>
              )}
              <Text style={styles.filterSectionTitle}>İlan Durumu</Text>
              <View style={styles.wrapChips}>
                {([['all', 'Tümü'], ['aktif', 'Aktif'], ['satildi', 'Satıldı']] as [StatusFilterKey, string][]).map(([key, label]) => {
                  const active = statusFilter === key;
                  return (
                    <TouchableOpacity key={key} onPress={() => setStatusFilter(key)} style={[styles.sizeChip, active && styles.sizeChipActive]}>
                      <Text style={[styles.sizeChipText, active && styles.sizeChipTextActive]}>{label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
            <TouchableOpacity style={[styles.primaryBtn, { marginTop: 12 }]} onPress={() => setFilterModalVisible(false)}>
              <Text style={styles.primaryBtnText}>Uygula ({filteredListings.length})</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={!!selectedListing && !lightboxVisible} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {selectedImages.length > 0 && (
              <View style={{ marginBottom: 12 }}>
                <FlatList
                  data={selectedImages}
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  keyExtractor={(_u, i) => `${i}`}
                  renderItem={({ item: uri, index }) => (
                    <TouchableOpacity activeOpacity={0.92} onPress={() => openLightbox(selectedImages, index, selectedListing)}>
                      <Image source={{ uri }} style={styles.modalCarouselImage} />
                    </TouchableOpacity>
                  )}
                />
                <Text style={styles.meta}>Tam ekran için fotoğrafa dokun ({selectedImages.length} fotoğraf)</Text>
              </View>
            )}
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>{selectedListing?.title}</Text>
              <Text style={[styles.badge, styles.badgeCategory]}>{selectedListing?.category}</Text>
            </View>
            <Text style={styles.price}>{selectedListing?.price} ₺</Text>
            {selectedMeta.pickupSpot && <Text style={styles.spotTag}>Teslim Noktası: {selectedMeta.pickupSpot}</Text>}
            {(selectedMeta.colors.length > 0 || selectedMeta.size) && (
              <Text style={styles.meta}>
                {selectedMeta.colors.length > 0 ? `Renk: ${selectedMeta.colors.join(', ')}` : ''}
                {selectedMeta.colors.length > 0 && selectedMeta.size ? ' • ' : ''}
                {selectedMeta.size ? `Beden: ${selectedMeta.size}` : ''}
              </Text>
            )}
            <Text style={{ marginVertical: 8, color: PALETTE.text }}>{selectedMeta.cleanDescription || 'Açıklama eklenmemiş.'}</Text>
            {selectedListing?.user_id === session.user.id && selectedListing && (
              <View style={[styles.actionRow, { marginBottom: 10 }]}>
                {selectedListing.status !== 'satildi' && (
                  <TouchableOpacity style={styles.smallBtn} onPress={() => handleMarkSold(selectedListing.id)}>
                    <Text style={styles.smallBtnText}>Satıldı</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={[styles.smallBtn, { backgroundColor: PALETTE.danger }]} onPress={() => handleDelete(selectedListing.id)}>
                  <Text style={styles.smallBtnText}>Sil</Text>
                </TouchableOpacity>
              </View>
            )}
            <TouchableOpacity style={styles.primaryBtn} onPress={() => setSelectedListing(null)}>
              <Text style={styles.primaryBtnText}>Kapat</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={lightboxVisible} animationType="fade" transparent={false}>
        <View style={styles.lightboxBackdrop}>
          <SafeAreaView style={styles.flex}>
            <View style={styles.lightboxTopBar}>
              <Text style={styles.lightboxCounter}>{lightboxIndex + 1} / {lightboxImages.length}</Text>
              <TouchableOpacity style={styles.lightboxCloseBtn} onPress={closeLightbox}>
                <Text style={styles.lightboxCloseText}>Kapat</Text>
              </TouchableOpacity>
            </View>
            <FlatList
              data={lightboxImages}
              horizontal
              pagingEnabled
              initialScrollIndex={lightboxIndex}
              getItemLayout={(_data, index) => ({ length: SCREEN_WIDTH, offset: SCREEN_WIDTH * index, index })}
              showsHorizontalScrollIndicator={false}
              keyExtractor={(_u, i) => `lb_${i}`}
              onMomentumScrollEnd={(e) => {
                const nextIdx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
                setLightboxIndex(Math.max(0, Math.min(nextIdx, lightboxImages.length - 1)));
              }}
              renderItem={({ item: uri }) => (
                <View style={styles.lightboxSlide}>
                  <Image source={{ uri }} style={styles.lightboxImage} resizeMode="contain" />
                </View>
              )}
            />
          </SafeAreaView>
        </View>
      </Modal>

      <View style={styles.tabBar}>
        {([['home', 'İlanlar'], ['create', 'Ekle'], ['mine', 'İlanlarım'],
            ['messages', 'Mesajlar'], ['profile', 'Profil']] as [TabKey, string][]).map(([key, label]) => {
          const active = tab === key;
          return (
            <TouchableOpacity key={key} style={[styles.tabItem, active && styles.tabItemActive]} onPress={() => setTab(key)}>
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: PALETTE.bg, paddingTop: Platform.OS === 'android' ? 10 : 4 },
  contentArea: { flex: 1 },
  flex: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: PALETTE.bg },
  welcomeScreen: { flex: 1, backgroundColor: '#EADFF8', overflow: 'hidden' },
  blobTopLeft: {
    position: 'absolute',
    top: -60,
    left: -50,
    width: 210,
    height: 180,
    borderRadius: 95,
    backgroundColor: '#CBB8EE',
  },
  blobTopRight: {
    position: 'absolute',
    top: 40,
    right: -70,
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: '#D6C6F3',
  },
  welcomeInner: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 24,
  },
  uniHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    marginTop: 8,
  },
  uniLogoCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 2.2,
    borderColor: '#4E377D',
    backgroundColor: '#F5EFFD',
    justifyContent: 'center',
    alignItems: 'center',
  },
  uniLogoText: { color: '#4E377D', fontWeight: '900', fontSize: 18, letterSpacing: 1 },
  uniDivider: { width: 1.5, height: 36, backgroundColor: '#7E69A8' },
  uniName: { color: '#4E377D', fontWeight: '800', fontSize: 17, letterSpacing: 1 },
  uniSub: { color: '#4E377D', fontWeight: '700', fontSize: 12, letterSpacing: 1.4 },
  heroBox: { alignItems: 'center', marginTop: 8 },
  heroIconsRow: { flexDirection: 'row', alignItems: 'center', gap: 18, marginBottom: 8 },
  toteMock: {
    width: 58,
    height: 64,
    borderRadius: 12,
    backgroundColor: '#F4E5DF',
    borderWidth: 2,
    borderColor: '#4E377D',
    justifyContent: 'center',
    alignItems: 'center',
  },
  toteFace: { fontSize: 22, color: '#4E377D', fontWeight: '700' },
  sparkle: { fontSize: 22, color: '#6E53A8' },
  hangerMock: { fontSize: 36, color: '#4E377D', fontWeight: '700' },
  heroTitle: { fontSize: 44, fontWeight: '900', color: '#442F73', textAlign: 'center', lineHeight: 49 },
  heroScript: { marginTop: 6, fontSize: 23, fontStyle: 'italic', fontWeight: '700', color: '#5A4396' },
  campusScene: {
    backgroundColor: '#DCCDF4',
    borderRadius: 24,
    padding: 14,
    borderWidth: 1.5,
    borderColor: '#B8A2E0',
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 10,
  },
  signpostColumn: { flex: 1.25, gap: 8 },
  signBoard: {
    backgroundColor: '#C5B0EA',
    borderWidth: 1.5,
    borderColor: '#4E377D',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  signBoardMid: { backgroundColor: '#B69EE3' },
  signText: { color: '#3B2766', fontWeight: '700', fontSize: 13 },
  buildingMock: {
    width: 104,
    height: 138,
    backgroundColor: '#ECE4F8',
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    borderWidth: 2,
    borderColor: '#4E377D',
    alignItems: 'center',
    paddingTop: 14,
    justifyContent: 'space-between',
  },
  clockCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#4E377D',
    justifyContent: 'center',
    alignItems: 'center',
  },
  clockText: { fontSize: 20 },
  buildingDoor: {
    width: 34,
    height: 46,
    backgroundColor: '#9C84C9',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderWidth: 1.5,
    borderColor: '#4E377D',
  },
  welcomeActions: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    padding: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: PALETTE.lilacBorder,
  },
  welcomePrimaryBtn: { flex: 1, backgroundColor: '#5B45D6', paddingVertical: 14, borderRadius: 14, alignItems: 'center' },
  welcomePrimaryText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  welcomeSecondaryBtn: {
    flex: 1,
    backgroundColor: PALETTE.lilacSoft,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: PALETTE.lilacBorder,
  },
  welcomeSecondaryText: { color: '#5B45D6', fontWeight: '700', fontSize: 15 },
  authSheetCard: { backgroundColor: PALETTE.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 28 },
  headerWrap: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 },
  headerWrapNoPad: { marginBottom: 10 },
  header: { fontSize: 24, fontWeight: '700', color: PALETTE.text },
  headerNoPad: { fontSize: 24, fontWeight: '700', color: PALETTE.text },
  headerSub: { fontSize: 13, color: PALETTE.muted, marginTop: 2 },
  sectionCard: { backgroundColor: PALETTE.surface, borderRadius: 18, padding: 14, borderWidth: 1, borderColor: PALETTE.lilacBorder },
  input: { backgroundColor: '#FCFBFD', borderWidth: 1, borderColor: PALETTE.lilacBorder, borderRadius: 12, padding: 12, marginBottom: 10, fontSize: 15, color: PALETTE.text },
  primaryBtn: { backgroundColor: PALETTE.primary, padding: 14, borderRadius: 12, alignItems: 'center' },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  linkText: { color: PALETTE.primaryDark, textAlign: 'center', fontWeight: '600' },
  catRow: { minHeight: 52, maxHeight: 54, flexGrow: 0, marginBottom: 4 },
  catRowContent: { paddingHorizontal: 14, paddingVertical: 4, alignItems: 'center', gap: 8 },
  catRowInline: { minHeight: 46, maxHeight: 48, flexGrow: 0 },
  catChip: { backgroundColor: PALETTE.lilacSoft, paddingHorizontal: 16, paddingVertical: 9, borderRadius: 20, borderWidth: 1, borderColor: PALETTE.lilacBorder, justifyContent: 'center', alignItems: 'center' },
  catChipActive: { backgroundColor: PALETTE.primary, borderColor: PALETTE.primary },
  catText: { color: PALETTE.text, fontWeight: '600', fontSize: 14 },
  catTextActive: { color: '#FFFFFF' },
  searchWrap: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingBottom: 8, gap: 8 },
  searchInput: { flex: 1, backgroundColor: PALETTE.surface, borderWidth: 1, borderColor: PALETTE.lilacBorder, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15, color: PALETTE.text },
  filterBtn: { backgroundColor: PALETTE.lilacSoft, borderWidth: 1, borderColor: PALETTE.lilacBorder, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, justifyContent: 'center', alignItems: 'center' },
  filterBtnActive: { backgroundColor: PALETTE.primary, borderColor: PALETTE.primary },
  filterBtnText: { color: PALETTE.primaryDark, fontWeight: '700', fontSize: 13 },
  filterBtnTextActive: { color: '#FFFFFF' },
  filterSheet: { backgroundColor: PALETTE.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18 },
  filterSectionTitle: { fontSize: 14, fontWeight: '700', color: PALETTE.text, marginTop: 12, marginBottom: 8 },
  wrapChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sizeChip: { backgroundColor: PALETTE.lilacSoft, borderWidth: 1, borderColor: PALETTE.lilacBorder, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12 },
  sizeChipActive: { backgroundColor: PALETTE.primary, borderColor: PALETTE.primary },
  sizeChipText: { color: PALETTE.text, fontWeight: '600', fontSize: 13 },
  sizeChipTextActive: { color: '#FFFFFF' },
  colorGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  checkboxRow: { flexDirection: 'row', alignItems: 'center', gap: 8, width: '48%', backgroundColor: '#FCFBFD', borderWidth: 1, borderColor: PALETTE.lilacBorder, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 9 },
  checkboxRowActive: { backgroundColor: PALETTE.lilacSoft, borderColor: PALETTE.primary },
  checkboxBox: { width: 18, height: 18, borderRadius: 5, borderWidth: 1.5, borderColor: PALETTE.muted, justifyContent: 'center', alignItems: 'center', backgroundColor: '#FFFFFF' },
  checkboxTick: { color: '#FFFFFF', fontSize: 12, fontWeight: '800', lineHeight: 14 },
  colorDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1, borderColor: 'rgba(38,34,56,0.2)' },
  checkboxLabel: { color: PALETTE.text, fontSize: 13, fontWeight: '600' },
  emptyCard: { backgroundColor: PALETTE.surface, borderRadius: 18, padding: 24, alignItems: 'center', borderWidth: 1, borderColor: PALETTE.lilacBorder, marginTop: 4 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: PALETTE.text },
  emptySub: { fontSize: 13, color: PALETTE.muted, marginTop: 6, textAlign: 'center' },
  card: { backgroundColor: PALETTE.surface, borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: PALETTE.lilacBorder, elevation: 1 },
  cardImage: { width: '100%', height: 170 },
  photoCountBadge: { position: 'absolute', right: 10, bottom: 10, backgroundColor: 'rgba(38, 34, 56, 0.72)', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  photoCountText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  placeholder: { justifyContent: 'center', alignItems: 'center', backgroundColor: PALETTE.lilacSoft },
  cardBody: { padding: 14 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 17, fontWeight: '700', color: PALETTE.text, flex: 1 },
  badge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, fontSize: 12, fontWeight: '700', overflow: 'hidden' },
  badgeCategory: { backgroundColor: PALETTE.skySoft, color: PALETTE.skyText },
  badgeSold: { backgroundColor: PALETTE.pinkSoft, color: PALETTE.pinkText },
  price: { fontSize: 16, fontWeight: '700', color: PALETTE.earth, marginTop: 4 },
  spotTag: { alignSelf: 'flex-start', backgroundColor: PALETTE.lilacSoft, color: PALETTE.primaryDark, fontSize: 12, fontWeight: '700', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, marginTop: 6, overflow: 'hidden' },
  meta: { fontSize: 12, color: PALETTE.muted, marginTop: 4 },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 14 },
  avatarImage: { width: 70, height: 70, borderRadius: 35 },
  avatarPlaceholder: { backgroundColor: PALETTE.lilacSoft, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: PALETTE.lilacBorder },
  avatarInitials: { fontSize: 24, fontWeight: '700', color: PALETTE.primaryDark },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: PALETTE.text, marginBottom: 6 },
  avatarPickerBtn: { backgroundColor: PALETTE.lilacSoft, borderWidth: 1, borderColor: PALETTE.lilacBorder, padding: 13, borderRadius: 12, alignItems: 'center', marginTop: 2, marginBottom: 10 },
  avatarPickerBtnText: { color: PALETTE.primaryDark, fontWeight: '700', fontSize: 14 },
  statPill: { alignSelf: 'flex-start', backgroundColor: PALETTE.lilacSoft, paddingHorizontal: 11, paddingVertical: 5, borderRadius: 999, marginTop: 8 },
  statPillText: { color: PALETTE.primaryDark, fontWeight: '600', fontSize: 12 },
  form: { padding: 16, gap: 6, paddingBottom: 28 },
  actionRow: { flexDirection: 'row', gap: 8, marginVertical: 8 },
  secondaryBtn: { flex: 1, backgroundColor: PALETTE.lilacSoft, padding: 11, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: PALETTE.lilacBorder },
  secondaryBtnText: { color: PALETTE.text, fontWeight: '600', fontSize: 13 },
  skyBtn: { flex: 1, backgroundColor: PALETTE.skySoft, padding: 11, borderRadius: 10, alignItems: 'center' },
  skyBtnText: { color: PALETTE.skyText, fontWeight: '700', fontSize: 13 },
  draftThumbWrap: { position: 'relative' },
  draftThumb: { width: 108, height: 108, borderRadius: 14 },
  removeThumbBtn: { position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(38, 34, 56, 0.78)', justifyContent: 'center', alignItems: 'center' },
  removeThumbText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700', lineHeight: 18 },
  smallBtn: { backgroundColor: PALETTE.primary, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  smallBtnText: { color: '#FFFFFF', fontWeight: '600', fontSize: 12 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(38, 34, 56, 0.45)', justifyContent: 'flex-end' },
    dmSheet: { backgroundColor: PALETTE.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18 },
  dmBubble: { maxWidth: '82%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16 },
  dmBubbleMine: { alignSelf: 'flex-end', backgroundColor: PALETTE.primary },
  dmBubbleOther: { alignSelf: 'flex-start', backgroundColor: PALETTE.lilacSoft },
  dmText: { color: PALETTE.text, fontSize: 14 },
  dmTextMine: { color: '#FFFFFF' },
  dmInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  modalCard: { backgroundColor: PALETTE.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18 },
  modalCarouselImage: { width: SCREEN_WIDTH - 36, height: 220, borderRadius: 14 },
  lightboxBackdrop: { flex: 1, backgroundColor: '#0E0D14' },
  lightboxTopBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 12 },
  lightboxCounter: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  lightboxCloseBtn: { backgroundColor: 'rgba(255,255,255,0.18)', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  lightboxCloseText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  lightboxSlide: { width: SCREEN_WIDTH, height: SCREEN_HEIGHT * 0.78, justifyContent: 'center', alignItems: 'center' },
  lightboxImage: { width: SCREEN_WIDTH, height: SCREEN_HEIGHT * 0.74 },
  
  

tabBar: {
  flexDirection: 'row',
  backgroundColor: PALETTE.surface,
  borderTopWidth: 1,
  borderTopColor: PALETTE.lilacBorder,
  paddingHorizontal: 8,
  paddingTop: 8,
  paddingBottom: 8,
  gap: 6,
  minHeight: 60,
},


  tabItem: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 12 },
  tabItemActive: { backgroundColor: PALETTE.lilacSoft },
  tabText: { color: PALETTE.muted, fontWeight: '600', fontSize: 13 },
  tabTextActive: { color: PALETTE.primaryDark, fontWeight: '700' },
});

