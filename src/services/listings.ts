import { supabase } from '../lib/supabase';

export type Listing = {
  id: string;
  user_id: string;
  title: string;
  price: number;
  category: string;
  description: string | null;
  image_url: string | null;
  latitude: number | null;
  longitude: number | null;
  status: string;
  created_at?: string;
};

export type CreateListingInput = {
  title: string;
  price: number;
  category: string;
  description: string;
  imageUri: string | null;
  latitude: number | null;
  longitude: number | null;
};

function uriToArrayBuffer(uri: string, errorMessage: string): Promise<ArrayBuffer> {
  if (uri.startsWith('data:')) {
    const base64 = uri.split(',')[1] ?? '';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return Promise.resolve(bytes.buffer);
  }

  return new Promise<ArrayBuffer>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.onload = () => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (reader.result instanceof ArrayBuffer) {
          resolve(reader.result);
        } else {
          reject(new Error(errorMessage));
        }
      };
      reader.onerror = () => reject(new Error('Dosya okuma hatası.'));
      reader.readAsArrayBuffer(xhr.response as Blob);
    };
    xhr.onerror = () => reject(new Error(errorMessage));
    xhr.responseType = 'blob';
    xhr.open('GET', uri, true);
    xhr.send(null);
  });
}

export async function uploadListingImage(uri: string, userId: string) {
  const filePath = `${userId}/${Date.now()}.jpg`;
  const arrayBuffer = await uriToArrayBuffer(uri, 'Görsel verisi okunamadı.');

  const { error } = await supabase.storage
    .from('listing-images')
    .upload(filePath, arrayBuffer, {
      contentType: 'image/jpeg',
      upsert: false,
    });

  if (error) throw error;

  const { data } = supabase.storage.from('listing-images').getPublicUrl(filePath);
  return data.publicUrl;
}

export async function uploadProfileAvatar(uri: string, userId: string) {
  const filePath = `avatars/${userId}/${Date.now()}.jpg`;
  const arrayBuffer = await uriToArrayBuffer(uri, 'Profil görseli okunamadı.');

  const { error } = await supabase.storage
    .from('listing-images')
    .upload(filePath, arrayBuffer, {
      contentType: 'image/jpeg',
      upsert: true,
    });

  if (error) throw error;

  const { data } = supabase.storage.from('listing-images').getPublicUrl(filePath);
  return data.publicUrl;
}

export async function fetchListings(category = 'Tümü'): Promise<Listing[]> {
  let query = supabase
    .from('listings')
    .select('*')
    .order('created_at', { ascending: false });

  if (category !== 'Tümü') {
    query = query.eq('category', category);
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as Listing[];
}

export async function createListing(input: CreateListingInput): Promise<Listing> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    throw new Error('Oturum bulunamadı.');
  }

  const userId = userData.user.id;
  let imageUrl: string | null = null;

  if (input.imageUri) {
    imageUrl = await uploadListingImage(input.imageUri, userId);
  }

  const { data, error } = await supabase
    .from('listings')
    .insert({
      user_id: userId,
      title: input.title,
      price: input.price,
      category: input.category,
      description: input.description || null,
      image_url: imageUrl,
      latitude: input.latitude,
      longitude: input.longitude,
      status: 'aktif',
    })
    .select()
    .single();

  if (error) throw error;
  return data as Listing;
}

export async function markAsSold(id: string): Promise<void> {
  const { error } = await supabase
    .from('listings')
    .update({ status: 'satildi' })
    .eq('id', id);

  if (error) throw error;
}

export async function deleteListing(id: string): Promise<void> {
  const { error } = await supabase.from('listings').delete().eq('id', id);
  if (error) throw error;
}