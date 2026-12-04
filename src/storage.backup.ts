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
