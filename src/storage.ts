import { supabase } from './supabase'
import { auth } from './firebase'

const BUCKET = 'nexus-files'

export async function uploadFile(file: File) {
  const user = auth.currentUser

  if (!user) throw new Error('Нужно войти в аккаунт')

  const extension = file.name.split('.').pop() || 'bin'
  const filePath = `${user.uid}/${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(filePath, file, {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
    })

  if (error) throw error

  const { data, error: urlError } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(filePath, 60 * 60 * 24 * 7)

  if (urlError) throw urlError

  return {
    url: data.signedUrl,
    path: filePath,
    name: file.name,
    type: file.type,
    size: file.size,
  }
}

export async function uploadSticker(file: File) {
  const user = auth.currentUser

  if (!user) throw new Error('Нужно войти в аккаунт')

  const extension = file.name.split('.').pop()?.toLowerCase() || 'png'
  const path = `${user.uid}/stickers/${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, {
      contentType: file.type,
      upsert: false,
    })

  if (error) throw error

  const { data, error: urlError } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, 60 * 60 * 24 * 7)

  if (urlError) throw urlError

  return {
    path,
    url: data.signedUrl,
    name: file.name,
  }
}

export async function deleteStickerFile(path: string) {
  const user = auth.currentUser

  if (!user || !path.startsWith(`${user.uid}/stickers/`)) {
    throw new Error('Нет доступа к этому стикеру')
  }

  const { error } = await supabase.storage
    .from(BUCKET)
    .remove([path])

  if (error) throw error
}

export async function getStickerUrl(path: string) {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, 60 * 60 * 24 * 7)

  if (error) throw error

  return data.signedUrl
}

export async function uploadAvatar(file: File) {
  const user = auth.currentUser
  if (!user) throw new Error('Нужно войти в аккаунт')

  if (!file.type.startsWith('image/')) {
    throw new Error('Выбери изображение')
  }

  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Фото должно быть не больше 5 МБ')
  }

  const extension = file.name.split('.').pop()?.toLowerCase() || 'jpg'
  const path = `${user.uid}/avatars/${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`

  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    contentType: file.type,
    upsert: false,
  })

  if (error) throw error

  const { data, error: urlError } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, 60 * 60 * 24 * 7)

  if (urlError) throw urlError

  return { path, url: data.signedUrl }
}

export async function getAvatarUrl(path: string) {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, 60 * 60 * 24 * 7)

  if (error) throw error
  return data.signedUrl
}
