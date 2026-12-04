
import { useEffect, useState } from 'react'
import EmojiPicker from 'emoji-picker-react'
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  type User,
} from 'firebase/auth'
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore'
import {
  Search,
  MessageCircle,
  Users,
  UserRound,
  LogOut,
  ArrowLeft,
  Send,
  Sparkles,
  Plus,
  Paperclip,
  Settings,
  Check,
  Sun,
  Moon,
  X,
  Smile,
} from 'lucide-react'
import { auth, db, rtdb } from './firebase'
import { ref, onValue, set, onDisconnect, serverTimestamp as rtdbServerTimestamp } from 'firebase/database'
import { uploadFile, uploadSticker, getStickerUrl, uploadAvatar, getAvatarUrl } from './storage'
import './App.css'

type CustomSticker = {
  id: string
  path: string
  name: string
  url?: string
}

type Profile = {
  uid: string
  username: string
  displayName: string
  photoURL?: string
  photoPath?: string
  isBlocked?: boolean
  blockedReason?: string
}

type Presence = {
  state?: string
  last_changed?: number
}

type Chat = {
  id: string
  participants: string[]
  lastMessage?: string
  lastMessageAt?: any
}

type Message = {
  id: string
  senderId: string
  text: string
  type?: 'text' | 'file' | 'sticker'
  fileURL?: string
  fileName?: string
  mimeType?: string
  storagePath?: string
  size?: number
  createdAt?: any
}


const BUILT_IN_STICKERS = [
  'hello', 'laugh', 'love', 'angry',
  'sad', 'sleep', 'wow', 'cool',
  'yes', 'no', 'party', 'think',
  'shy', 'cry', 'wink', 'hello2',
] as const

function getTime(value: any) {
  if (!value) return ''
  const date = value.toDate ? value.toDate() : new Date(value)
  if (isNaN(date.getTime())) return ''
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })
}

function Avatar({
  name,
  photoURL,
  big = false,
}: {
  name: string
  photoURL?: string
  big?: boolean
}) {
  return (
    <div className={`avatar ${big ? 'avatar-big' : ''}`}>
      {photoURL ? (
        <img src={photoURL} alt="" onError={e => {
          e.currentTarget.style.display = 'none'
        }} />
      ) : (
        (name || '?').slice(0, 1).toUpperCase()
      )}
    </div>
  )
}

function formatLastSeen(value?: number) {
  if (!value) return 'Был(а) недавно'
  const diff = Date.now() - value
  if (diff < 60000) return 'Был(а) только что'
  if (diff < 3600000) return `Был(а) ${Math.floor(diff / 60000)} мин. назад`
  return `Был(а) ${new Date(value).toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })}`
}

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [users, setUsers] = useState<Profile[]>([])
  const [presence, setPresence] = useState<Record<string, Presence>>({})
  const [ownProfile, setOwnProfile] = useState<Profile | null>(null)
  const [chats, setChats] = useState<Chat[]>([])
  const [messages, setMessages] = useState<Message[]>([])
  const [activeChat, setActiveChat] = useState<Chat | null>(null)
  const [message, setMessage] = useState('')
  const [uploadingFile, setUploadingFile] = useState(false)
  const [showStickerPicker, setShowStickerPicker] = useState(false)
  const [activePickerTab, setActivePickerTab] = useState<'stickers' | 'emoji'>('stickers')
  const [customStickers, setCustomStickers] = useState<CustomSticker[]>([])
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [savingProfile, setSavingProfile] = useState(false)
  const [editingProfile, setEditingProfile] = useState(false)
  const [editName, setEditName] = useState('')
  const [editUsername, setEditUsername] = useState('')
  const [editPhoto, setEditPhoto] = useState('')
  const [editPhotoPath, setEditPhotoPath] = useState('')
  const [avatarUploading, setAvatarUploading] = useState(false)
  const OWNER_UID = 'YFNbpkAXQ8O6ffPY2YAmkguJpY73'
  const isOwner = user?.uid === OWNER_UID
  const [announcement, setAnnouncement] = useState('')
  const [announcementBusy, setAnnouncementBusy] = useState(false)
  const [ownerSearch, setOwnerSearch] = useState('')
  const [page, setPage] = useState<'chats' | 'contacts' | 'profile' | 'owner'>('chats')
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    return localStorage.getItem('nexus-theme') === 'light' ? 'light' : 'dark'
  })

  async function toggleUserBlock(profile: Profile) {
    if (!isOwner || profile.uid === OWNER_UID) return

    try {
      const blocked = !profile.isBlocked
      await updateDoc(doc(db, 'users', profile.uid), {
        isBlocked: blocked,
        blockedReason: blocked ? 'Заблокирован владельцем NEXUS' : '',
        blockedAt: blocked ? serverTimestamp() : null,
      })
      setError('')
    } catch (e: any) {
      setError(e.message || 'Не удалось изменить блокировку')
    }
  }

  async function publishAnnouncement() {
    if (!isOwner || !announcement.trim()) return
    try {
      setAnnouncementBusy(true)
      await addDoc(collection(db, 'announcements'), {
        text: announcement.trim(),
        author: 'NEXUS',
        createdAt: serverTimestamp(),
        status: 'published'
      })
      setAnnouncement('')
      setError('')
    } catch (e: any) {
      setError(e.message || 'Не удалось опубликовать объявление')
    } finally {
      setAnnouncementBusy(false)
    }
  }

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    localStorage.setItem('nexus-theme', next)
  }

  const filteredUsers = users.filter(profile => {
    const value = search.trim().toLowerCase().replace(/^@/, '')
    return (
      profile.username?.toLowerCase().includes(value) ||
      profile.displayName?.toLowerCase().includes(value)
    )
  })

  const filteredChats = chats.filter(chat => {
    const otherUid = chat.participants.find(id => id !== user?.uid)
    const profile = users.find(u => u.uid === otherUid)
    const value = search.trim().toLowerCase().replace(/^@/, '')
    return (
      profile?.username?.toLowerCase().includes(value) ||
      profile?.displayName?.toLowerCase().includes(value) ||
      chat.lastMessage?.toLowerCase().includes(value)
    )
  })

  const [showContactProfile, setShowContactProfile] = useState(false)

  const activeProfile = activeChat
    ? users.find(u =>
        activeChat.participants.includes(u.uid) && u.uid !== user?.uid
      )
    : null

  const activePresence = activeProfile ? presence[activeProfile.uid] : null

  useEffect(() => {
    if (!user) {
      setPresence({})
      return
    }

    const connectedRef = ref(rtdb, '.info/connected')
    const userStatusRef = ref(rtdb, `status/${user.uid}`)

    const unsubscribe = onValue(connectedRef, snapshot => {
      if (snapshot.val() !== true) return

      onDisconnect(userStatusRef).set({
        state: 'offline',
        last_changed: rtdbServerTimestamp(),
      }).then(() => set(userStatusRef, {
        state: 'online',
        last_changed: rtdbServerTimestamp(),
      })).catch(e => setError(e.message))
    })

    return () => unsubscribe()
  }, [user])

  useEffect(() => {
    if (!user) {
      setPresence({})
      return
    }

    return onValue(ref(rtdb, 'status'), snapshot => {
      setPresence(snapshot.val() || {})
    }, e => setError(e.message))
  }, [user])

  useEffect(() => {
    return onAuthStateChanged(auth, currentUser => {
      setUser(currentUser)
      setActiveChat(null)
      setError('')

      if (currentUser) {
        const defaultName = `user_${currentUser.uid.slice(0, 8)}`
        void (async () => {
          try {
            const profileRef = doc(db, 'users', currentUser.uid)
            const snapshot = await getDoc(profileRef)
            if (!snapshot.exists()) {
              await setDoc(profileRef, {
                uid: currentUser.uid,
                username: defaultName,
                displayName: defaultName,
                photoURL: '',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              })
            }
          } catch (e: any) {
            setError(e.message || 'Ошибка загрузки профиля')
          }
        })()
      } else {
        setOwnProfile(null)
        setUsers([])
        setChats([])
        setMessages([])
        setPage('chats')
      }
    })
  }, [])

  useEffect(() => {
    if (!user) return
    return onSnapshot(doc(db, 'users', user.uid), snapshot => {
      if (snapshot.exists()) {
        const profile = snapshot.data() as Profile
        setOwnProfile(profile)
        if (profile.photoPath) {
          getAvatarUrl(profile.photoPath).then(url => {
            setOwnProfile(current => current ? { ...current, photoURL: url } : current)
          }).catch(e => setError(e.message))
        }
      }
    }, e => setError(e.message))
  }, [user])

  useEffect(() => {
    if (!user) return

    let cancelled = false
    const unsubscribe = onSnapshot(collection(db, 'users'), snapshot => {
      const profiles = snapshot.docs
        .map(d => d.data() as Profile)
        .filter(profile => profile.uid !== user.uid)

      // Сначала сразу показываем список, не ожидая аватарки
      setUsers(profiles)

      profiles.forEach(async profile => {
        if (!profile.photoPath) return
        try {
          const url = await getAvatarUrl(profile.photoPath)
          if (cancelled) return
          setUsers(current => current.map(item =>
            item.uid === profile.uid ? { ...item, photoURL: url } : item
          ))
        } catch {
          // Оставляем стандартный аватар
        }
      })
    }, e => setError(e.message))

    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [user])

  useEffect(() => {
    if (!user) return
    const q = query(
      collection(db, 'chats'),
      where('participants', 'array-contains', user.uid)
    )

    return onSnapshot(q, snapshot => {
      const list = snapshot.docs.map(d => ({
        id: d.id,
        ...d.data(),
      })) as Chat[]

      list.sort(
        (a, b) =>
          (b.lastMessageAt?.seconds || 0) -
          (a.lastMessageAt?.seconds || 0)
      )

      setChats(list)
      setActiveChat(current => {
        if (!current) return null
        return list.find(c => c.id === current.id) || current
      })
    }, e => setError(e.message))
  }, [user])

  async function addCustomSticker(file: File) {
    if (!user) return
    if (!file.type.startsWith('image/')) {
      setError('Выбери изображение')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Стикер должен быть меньше 5 МБ')
      return
    }

    try {
      setUploadingFile(true)
      setError('')
      const uploaded = await uploadSticker(file)
      await addDoc(collection(db, 'users', user.uid, 'stickers'), {
        path: uploaded.path,
        name: uploaded.name,
        createdAt: serverTimestamp(),
      })
    } catch (e: any) {
      setError(e.message || 'Не удалось добавить стикер')
    } finally {
      setUploadingFile(false)
    }
  }

  async function sendCustomSticker(sticker: CustomSticker) {
    if (!user || !activeChat) return

    try {
      await addDoc(
        collection(db, 'chats', activeChat.id, 'messages'),
        {
          senderId: user.uid,
          text: sticker.name,
          type: 'sticker',
          storagePath: sticker.path,
          createdAt: serverTimestamp(),
        }
      )

      await updateDoc(doc(db, 'chats', activeChat.id), {
        lastMessage: 'Стикер',
        lastMessageAt: serverTimestamp(),
        lastSenderId: user.uid,
      })
    } catch (e: any) {
      setError(e.message || 'Не удалось отправить стикер')
    }
  }

  async function removeCustomSticker(sticker: CustomSticker) {
    if (!user) return

    try {
      await deleteDoc(
        doc(db, 'users', user.uid, 'stickers', sticker.id)
      )
    } catch (e: any) {
      setError(e.message || 'Не удалось удалить стикер')
    }
  }

  useEffect(() => {
    if (!user) {
      setCustomStickers([])
      return
    }

    return onSnapshot(
      collection(db, 'users', user.uid, 'stickers'),
      snapshot => {
        void Promise.all(snapshot.docs.map(async d => {
          const data = d.data() as Omit<CustomSticker, 'id'>
          let url = ''
          try {
            url = await getStickerUrl(data.path)
          } catch (e) {
            console.error('Не удалось загрузить стикер', e)
          }
          return { id: d.id, ...data, url }
        })).then(setCustomStickers)
      },
      e => setError(e.message)
    )
  }, [user])

  useEffect(() => {
    if (!user || !activeChat) {
      setMessages([])
      return
    }

    let cancelled = false
    const q = query(
      collection(db, 'chats', activeChat.id, 'messages'),
      orderBy('createdAt', 'asc')
    )

    const unsubscribe = onSnapshot(q, snapshot => {
      void Promise.all(snapshot.docs.map(async d => {
        const data = d.data() as Omit<Message, 'id'>
        let fileURL = data.fileURL

        if (data.type === 'sticker' && data.storagePath) {
          try {
            fileURL = await getStickerUrl(data.storagePath)
          } catch (e) {
            console.error('Не удалось получить стикер', e)
          }
        }

        return { id: d.id, ...data, fileURL } as Message
      })).then(list => {
        if (!cancelled) setMessages(list)
      })
    }, e => setError(e.message))

    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [user, activeChat?.id])

  useEffect(() => {
    if (ownProfile) {
      setEditName(ownProfile.displayName || '')
      setEditUsername(ownProfile.username || '')
      setEditPhoto(ownProfile.photoURL || '')
      setEditPhotoPath(ownProfile.photoPath || '')
    }
  }, [ownProfile])

  async function register() {
    if (!email || !password) {
      setError('Заполни все поля')
      return
    }
    try {
      setLoading(true)
      setError('')
      await createUserWithEmailAndPassword(auth, email, password)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  async function login() {
    if (!email || !password) {
      setError('Заполни все поля')
      return
    }
    try {
      setLoading(true)
      setError('')
      await signInWithEmailAndPassword(auth, email, password)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  async function saveProfile() {
    if (!user) return

    const cleanName = editName.trim()
    const cleanUsername = editUsername.trim().replace(/^@/, '').toLowerCase()

    if (!cleanName || !cleanUsername) {
      setError('Заполни имя и username')
      return
    }

    if (!/^[a-z0-9_]{3,20}$/.test(cleanUsername)) {
      setError('Username: 3–20 символов, только a-z, цифры и _')
      return
    }

    try {
      setSavingProfile(true)
      setError('')
      await setDoc(doc(db, 'users', user.uid), {
        uid: user.uid,
        displayName: cleanName,
        username: cleanUsername,
        photoURL: editPhoto.trim(),
        photoPath: editPhotoPath,
        updatedAt: serverTimestamp(),
      }, { merge: true })

      setEditingProfile(false)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setSavingProfile(false)
    }
  }

  async function openChat(profile: Profile) {
    if (!user) return
    try {
      setError('')
      const participants = [user.uid, profile.uid].sort()
      const chatId = participants.join('_')
      const chatRef = doc(db, 'chats', chatId)
      const snapshot = await getDoc(chatRef)

      if (!snapshot.exists()) {
        await setDoc(chatRef, {
          participants,
          createdAt: serverTimestamp(),
          lastMessage: '',
          lastMessageAt: serverTimestamp(),
          lastSenderId: '',
        })
      }

      setActiveChat({ id: chatId, participants })
      setPage('chats')
    } catch (e: any) {
      setError(e.message)
    }
  }

  async function sendMessage() {
    if (!user || !activeChat || !message.trim()) return

    const text = message.trim()
    setMessage('')

    try {
      await addDoc(
        collection(db, 'chats', activeChat.id, 'messages'),
        {
          senderId: user.uid,
          text,
          createdAt: serverTimestamp(),
        }
      )

      await updateDoc(doc(db, 'chats', activeChat.id), {
        lastMessage: text,
        lastMessageAt: serverTimestamp(),
        lastSenderId: user.uid,
      })
    } catch (e: any) {
      setError(e.message)
      setMessage(text)
    }
  }

  async function sendFile(file: File) {
    if (!user || !activeChat) return

    if (file.size > 15 * 1024 * 1024) {
      setError('Максимальный размер файла — 15 МБ')
      return
    }

    try {
      setUploadingFile(true)
      setError('')

      const uploaded = await uploadFile(file)

      await addDoc(
        collection(db, 'chats', activeChat.id, 'messages'),
        {
          senderId: user.uid,
          text: file.name,
          type: 'file',
          fileURL: uploaded.url,
          fileName: uploaded.name,
          mimeType: uploaded.type,
          storagePath: uploaded.path,
          size: uploaded.size,
          createdAt: serverTimestamp(),
        }
      )

      await updateDoc(doc(db, 'chats', activeChat.id), {
        lastMessage: 'Файл: ' + file.name,
        lastMessageAt: serverTimestamp(),
        lastSenderId: user.uid,
      })
    } catch (e: any) {
      setError(e.message || 'Не удалось загрузить файл')
    } finally {
      setUploadingFile(false)
    }
  }


  async function sendSticker(sticker: string) {
    if (!user || !activeChat) return
    if (!BUILT_IN_STICKERS.includes(sticker as typeof BUILT_IN_STICKERS[number])) return

    try {
      setError('')
      await addDoc(
        collection(db, 'chats', activeChat.id, 'messages'),
        {
          senderId: user.uid,
          text: sticker,
          type: 'sticker',
          createdAt: serverTimestamp(),
        }
      )

      await updateDoc(doc(db, 'chats', activeChat.id), {
        lastMessage: 'Стикер',
        lastMessageAt: serverTimestamp(),
        lastSenderId: user.uid,
      })
    } catch (e: any) {
      setError(e.message || 'Не удалось отправить стикер')
    }
  }

  if (!user) {
    return (
      <main className="auth-page">
        <div className="auth-decoration decoration-one" />
        <div className="auth-decoration decoration-two" />
        <div className="auth-card">
          <div className="brand-icon"><MessageCircle size={30} /></div>
          <div className="auth-brand">NEXUS</div>
          <h1>Твоё общение начинается здесь</h1>
          <p className="auth-subtitle">
            Общайся, находи друзей и оставайся на связи
          </p>

          <label>Email</label>
          <input
            placeholder="name@example.com"
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
          />

          <label>Пароль</label>
          <input
            placeholder="Введи пароль"
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
          />

          {error && <div className="error">{error}</div>}

          <button className="primary-button auth-submit" onClick={login} disabled={loading}>
            {loading ? 'Подожди...' : 'Войти'}
          </button>
          <button className="auth-register" onClick={register} disabled={loading}>
            Создать аккаунт
          </button>
        </div>
      </main>
    )
  }

  const myName = ownProfile?.displayName || ownProfile?.username || 'Пользователь'

  return (
    <main className={`app-shell ${activeChat ? 'has-active-chat' : ''} ${theme === 'light' ? 'light-theme' : ''}`}>
      <aside className={`sidebar ${activeChat ? 'sidebar-hidden' : ''}`}>
        <div className="brand-row">
          <div className="brand-icon small-brand">
            <MessageCircle size={22} />
          </div>
          <div>
            <div className="brand-name">NEXUS</div>
            <div className="brand-caption">MESSENGER 2.0</div>
          </div>
          <span className="brand-sparkle"><Sparkles size={17} /></span>
        </div>

        <div className="sidebar-heading">
          <div>
            <h2>
              {page === 'contacts' ? 'Контакты' : page === 'profile' ? 'Профиль' : page === 'owner' ? 'OWNER' : 'Сообщения'}
            </h2>
            <p>Всегда на связи</p>
          </div>
          <button
            className="icon-button add-button"
            onClick={() => {
              setPage('contacts')
              setActiveChat(null)
            }}
            title="Найти пользователя"
          >
            <Plus size={21} />
          </button>
        </div>

        <div className="search-box">
          <Search size={18} />
          <input
            type="search"
            placeholder={page === 'contacts' ? 'Поиск контактов...' : 'Поиск чатов...'}
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          {search && (
            <button onClick={() => setSearch('')} aria-label="Очистить поиск">
              <X size={17} />
            </button>
          )}
        </div>

        {page === 'owner' && isOwner && (
          <div className="sidebar-list">
            <div className="section-label">ПАНЕЛЬ ВЛАДЕЛЬЦА</div>
            <div className="profile-card owner-card">
              <span className="owner-badge">★ NEXUS OWNER</span>
              <h3>NEXUS</h3>
              <p>@NEXUS</p>
              <div className="profile-info">
                <span>Доступные пользователи</span>
                <b>{users.length}</b>
              </div>
              <div className="profile-info">
                <span>Твои чаты</span>
                <b>{chats.length}</b>
              </div>
              <label>Новое объявление</label>
              <textarea
                value={announcement}
                onChange={e => setAnnouncement(e.target.value)}
                placeholder="Напиши объявление для пользователей..."
                maxLength={500}
              />
              <button
                className="primary-button"
                onClick={publishAnnouncement}
                disabled={announcementBusy || !announcement.trim()}
              >
                {announcementBusy ? 'Публикация...' : 'Опубликовать'}
              </button>
              <label>Пользователи</label>
              <input
                value={ownerSearch}
                onChange={e => setOwnerSearch(e.target.value)}
                placeholder="Поиск по имени или username..."
              />
              <div className="owner-user-list">
                {users.filter(profile => {
                  const value = ownerSearch.trim().toLowerCase().replace(/^@/, '')
                  return !value ||
                    (profile.displayName || '').toLowerCase().includes(value) ||
                    (profile.username || '').toLowerCase().includes(value)
                }).map(profile => (
                  <div className="owner-user-row" key={profile.uid}>
                    <div>
                      <b>{profile.displayName || 'Пользователь'}</b>
                      <small>@{profile.username || 'user'}</small>
                      {profile.isBlocked && <small>Заблокирован</small>}
                    </div>
                    <button
                      className="owner-action-button"
                      onClick={() => toggleUserBlock(profile)}
                    >
                      {profile.isBlocked ? 'Разблокировать' : 'Заблокировать'}
                    </button>
                  </div>
                ))}
              </div>
              {error && <div className="error">{error}</div>}
            </div>
          </div>
        )}

        {page === 'chats' && (
          <>
            <div className="section-label">НЕДАВНИЕ ЧАТЫ</div>
            <div className="sidebar-list">
              {filteredChats.length === 0 && (
                <div className="empty-state">
                  <MessageCircle size={27} />
                  <b>Пока тихо</b>
                  <span>Найди пользователя и начни общение</span>
                  <button onClick={() => setPage('contacts')}>Найти людей</button>
                </div>
              )}

              {filteredChats.map(chat => {
                const otherUid = chat.participants.find(id => id !== user.uid)
                const profile = users.find(u => u.uid === otherUid)
                const name = profile?.displayName || profile?.username || 'Пользователь'

                return (
                  <button
                    className={`chat-item ${activeChat?.id === chat.id ? 'selected' : ''}`}
                    key={chat.id}
                    onClick={() => setActiveChat(chat)}
                  >
                    <Avatar name={name} photoURL={profile?.photoURL} />
                    <span className="chat-item-info">
                      <span className="chat-item-top">
                        <b>{name}</b>
                        <small>{getTime(chat.lastMessageAt)}</small>
                      </span>
                      <span className="chat-preview">
                        {chat.lastMessage || 'Начните общение'}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          </>
        )}

        {page === 'contacts' && (
          <>
            <div className="section-label">ПОЛЬЗОВАТЕЛИ</div>
            <div className="sidebar-list">
              {filteredUsers.length === 0 && (
                <div className="empty-state">
                  <Users size={27} />
                  <b>Никого не найдено</b>
                  <span>Попробуй изменить запрос</span>
                </div>
              )}

              {filteredUsers.map(profile => (
                <button
                  className="chat-item"
                  key={profile.uid}
                  onClick={() => openChat(profile)}
                >
                  <Avatar
                    name={profile.displayName || profile.username}
                    photoURL={profile.photoURL}
                  />
                  <span className="chat-item-info">
                    <span className="chat-item-top">
                      <b>{profile.displayName || profile.username}</b>
                    </span>
                    <span className="chat-preview">@{profile.username}</span>
                  </span>
                  <span className="contact-message">
                    <MessageCircle size={17} />
                  </span>
                </button>
              ))}
            </div>
          </>
        )}

        {page === 'profile' && (
          <div className="profile-card">
            <div className="profile-avatar-wrap">
              <Avatar name={myName} photoURL={ownProfile?.photoURL} big />
              <span className="online-dot" />
            </div>

            <h3>{myName}</h3>
            <p>@{ownProfile?.username || 'user'}</p>
            <p className="profile-email">{user.email}</p>

            {!editingProfile ? (
              <>
                <div className="profile-info">
                  <span>Статус аккаунта</span>
                  <b>Активен</b>
                </div>
                <button
                  className="primary-button profile-edit-button"
                  onClick={() => {
                    setEditName(ownProfile?.displayName || '')
                    setEditUsername(ownProfile?.username || '')
                    setEditPhoto(ownProfile?.photoURL || '')
                    setEditPhotoPath(ownProfile?.photoPath || '')
                    setEditingProfile(true)
                  }}
                >
                  <Settings size={17} /> Изменить профиль
                </button>
              </>
            ) : (
              <div className="profile-editor">
                <label>Отображаемое имя</label>
                <input
                  value={editName}
                  onChange={e => setEditName(e.target.value)}
                  maxLength={40}
                  placeholder="Твоё имя"
                />

                <label>Username</label>
                <input
                  value={editUsername}
                  onChange={e => setEditUsername(e.target.value)}
                  maxLength={20}
                  placeholder="username"
                />

                <label>Выбрать фото из файлов</label>
                <input
                  type="file"
                  accept="image/*"
                  disabled={avatarUploading}
                  onChange={async e => {
                    const input = e.currentTarget
                    const file = input.files?.[0]
                    if (!file) return
                    try {
                      setAvatarUploading(true)
                      setError('')
                      const uploaded = await uploadAvatar(file)
                      setEditPhotoPath(uploaded.path)
                      setEditPhoto(uploaded.url)
                    } catch (err: any) {
                      setError(err.message || 'Не удалось загрузить фото')
                    } finally {
                      setAvatarUploading(false)
                      input.value = ''
                    }
                  }}
                />
                {avatarUploading && <p>Загружаем фото...</p>}
                <label>Или ссылка на аватар</label>
                <input
                  value={editPhoto}
                  onChange={e => setEditPhoto(e.target.value)}
                  placeholder="https://example.com/photo.jpg"
                />

                <div className="profile-editor-actions">
                  <button
                    className="primary-button"
                    onClick={saveProfile}
                    disabled={savingProfile}
                  >
                    <Check size={17} />
                    {savingProfile ? 'Сохранение...' : 'Сохранить'}
                  </button>
                  <button
                    className="cancel-button"
                    onClick={() => setEditingProfile(false)}
                  >
                    Отмена
                  </button>
                </div>
              </div>
            )}

            <button className="logout-button" onClick={() => signOut(auth)}>
              <LogOut size={17} /> Выйти из аккаунта
            </button>
          </div>
        )}

        <nav className="bottom-nav">
          <button
            className={page === 'chats' ? 'nav-active' : ''}
            onClick={() => {
              setPage('chats')
              setActiveChat(null)
            }}
          >
            <MessageCircle size={20} />
            <span>Чаты</span>
          </button>
          <button
            className={page === 'contacts' ? 'nav-active' : ''}
            onClick={() => {
              setPage('contacts')
              setActiveChat(null)
            }}
          >
            <Users size={20} />
            <span>Контакты</span>
          </button>
          <button
            className={page === 'profile' ? 'nav-active' : ''}
            onClick={() => {
              setPage('profile')
              setActiveChat(null)
            }}
          >
            <UserRound size={20} />
            <span>Профиль</span>
          </button>
          {isOwner && (
          <button
            className={page === 'owner' ? 'nav-active' : ''}
            onClick={() => {
              setPage('owner')
              setActiveChat(null)
            }}
          >
            <Sparkles size={20} />
            <span>OWNER</span>
          </button>
        )}
        <button onClick={toggleTheme} title="Переключить тему">
            {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
            <span>{theme === 'dark' ? 'Светлая' : 'Тёмная'}</span>
          </button>
        </nav>
      </aside>

      <section className={`conversation ${activeChat ? 'conversation-open' : ''}`}>
        

        {!activeChat ? (
          <div className="welcome-screen">
            <div className="welcome-orb">
              <MessageCircle size={48} />
              <span><Sparkles size={19} /></span>
            </div>
            <h1>Твоя связь с миром</h1>
            <p>Выбери чат или найди нового собеседника.</p>
            <button
              className="primary-button"
              onClick={() => setPage('contacts')}
            >
              <Plus size={18} /> Найти собеседника
            </button>
            <div className="welcome-footer">
              NEXUS MESSENGER · ОБЩАЙСЯ СВОБОДНО
            </div>
          </div>
        ) : (
          <>
            <header className="conversation-header">
              <button
                className="back-button"
                onClick={() => setActiveChat(null)}
                aria-label="Назад к чатам"
              >
                <ArrowLeft size={21} />
              </button>
              <button
                className="conversation-person-button"
                onClick={() => setShowContactProfile(true)}
              >
                <Avatar
                  name={activeProfile?.displayName || activeProfile?.username || 'П'}
                  photoURL={activeProfile?.photoURL}
                />
                <div className="conversation-person">
                  <b>{activeProfile?.displayName || activeProfile?.username || 'Пользователь'}</b>
                  <span>@{activeProfile?.username || 'user'}</span>
                  <span className={`presence-text ${activePresence?.state === 'online' ? 'online' : ''}`}>
                    {activePresence?.state === 'online' ? 'В сети' : formatLastSeen(activePresence?.last_changed)}
                  </span>
                </div>
              </button>
            </header>

            {showContactProfile && activeProfile && (
              <div
                className="contact-profile-overlay"
                onClick={() => setShowContactProfile(false)}
              >
                <div
                  className="contact-profile-card"
                  onClick={e => e.stopPropagation()}
                >
                  <button
                    className="contact-profile-close"
                    onClick={() => setShowContactProfile(false)}
                  >
                    ×
                  </button>
                  <Avatar
                    name={activeProfile.displayName || activeProfile.username || 'П'}
                    photoURL={activeProfile.photoURL}
                  />
                  <h2>{activeProfile.displayName || 'Пользователь'}</h2>
                  <p>@{activeProfile.username || 'user'}</p>
                  <span className={`contact-profile-label ${activePresence?.state === 'online' ? 'online' : ''}`}>
                    {activePresence?.state === 'online' ? 'В сети' : formatLastSeen(activePresence?.last_changed)}
                  </span>
                </div>
              </div>
            )}

            <div className="messages-area">
              <div className="messages-date">НАЧАЛО ПЕРЕПИСКИ</div>
              {messages.length === 0 && (
                <div className="first-message">
                  <div className="first-message-icon">
                    <Sparkles size={22} />
                  </div>
                  <b>Это начало вашей истории</b>
                  <span>Отправь первое сообщение!</span>
                </div>
              )}

              {messages.map(msg => (
                <div
                  key={msg.id}
                  className={`message-row ${msg.senderId === user.uid ? 'message-mine' : 'message-theirs'}`}
                >
                  <div className="message-bubble">
                    {msg.type === 'file' ? (
                      <a
                        className="message-file"
                        href={msg.fileURL}
                        target="_blank"
                        rel="noreferrer"
                        download={msg.fileName}
                      >
                        {msg.mimeType?.startsWith('image/') ? (
                          <img src={msg.fileURL} alt={msg.fileName || 'Фото'} />
                        ) : (
                          <span>📎 {msg.fileName || msg.text}</span>
                        )}
                      </a>
                    ) : msg.type === 'sticker' ? (
                      msg.storagePath && msg.fileURL ? (
                        <img
                          className="message-sticker-image"
                          src={msg.fileURL}
                          alt="Стикер"
                        />
                      ) : BUILT_IN_STICKERS.includes(msg.text as typeof BUILT_IN_STICKERS[number]) ? (
                        <img
                          className="message-sticker-image"
                          src={`/stickers/${msg.text}.png`}
                          alt="Стикер"
                        />
                      ) : (
                        <div className="message-sticker">{msg.text}</div>
                      )
                    ) : (
                      <div>{msg.text}</div>
                    )}
                    <small>{getTime(msg.createdAt)}</small>
                  </div>
                </div>
              ))}
            </div>

            <form
              className="message-composer"
              onSubmit={e => {
                e.preventDefault()
                sendMessage()
              }}
            >
              {showStickerPicker && (
                <div className="sticker-picker">
                  <div className="sticker-picker-tabs">
                    <button type="button" className={activePickerTab === 'stickers' ? 'active' : ''} onClick={() => setActivePickerTab('stickers')}>
                      Стикеры
                    </button>
                    <button type="button" className={activePickerTab === 'emoji' ? 'active' : ''} onClick={() => setActivePickerTab('emoji')}>
                      Эмодзи
                    </button>
                  </div>

                  {activePickerTab === 'stickers' ? (
                    <div className="sticker-picker-stickers">
                      <div className="custom-stickers-area">
                        <div className="custom-stickers-grid">
                          <button type="button" className="sticker-add-tile" onClick={() => document.getElementById('nexus-sticker-upload')?.click()}>
                            <Plus size={27} />
                            <span>Добавить</span>
                          </button>
                          {customStickers.map(sticker => (
                            <div className="custom-sticker-item" key={sticker.id}>
                              <button type="button" className="custom-sticker-choice" title={sticker.name} onClick={() => {
                                void sendCustomSticker(sticker)
                                setShowStickerPicker(false)
                              }}>
                                {sticker.url && <img src={sticker.url} alt={sticker.name} />}
                              </button>
                              <button type="button" className="custom-sticker-delete" title="Убрать из коллекции" onClick={() => void removeCustomSticker(sticker)}>
                                ×
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="built-in-stickers-area">
                        <div className="built-in-stickers-title">Стандартные стикеры</div>
                        <div className="built-in-stickers-grid">
                          {BUILT_IN_STICKERS.map(sticker => (
                            <button key={sticker} type="button" className="built-in-sticker-choice" title={sticker} onClick={() => {
                              void sendSticker(sticker)
                              setShowStickerPicker(false)
                            }}>
                              <img src={`/stickers/${sticker}.png`} alt={sticker} />
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="sticker-emoji-area">
                      <EmojiPicker
                        onEmojiClick={emojiData => setMessage(value => value + emojiData.emoji)}
                        width="100%"
                        height={300}
                        searchDisabled
                        previewConfig={{ showPreview: false }}
                        lazyLoadEmojis
                      />
                    </div>
                  )}
                </div>
              )}
              <input
                id="nexus-sticker-upload"
                type="file"
                accept="image/*"
                hidden
                onChange={e => {
                  const file = e.target.files?.[0]
                  if (file) void addCustomSticker(file)
                  e.currentTarget.value = ''
                }}
              />
              <input
                id="nexus-file-upload"
                type="file"
                hidden
                onChange={e => {
                  const file = e.target.files?.[0]
                  if (file) void sendFile(file)
                  e.currentTarget.value = ''
                }}
              />
              <button
                type="button"
                className="sticker-button"
                onClick={() => setShowStickerPicker(value => !value)}
                aria-label="Открыть стикеры"
              >
                <Smile size={20} />
              </button>
              <button
                type="button"
                className="attachment-button"
                disabled={uploadingFile}
                onClick={() => document.getElementById('nexus-file-upload')?.click()}
                aria-label="Прикрепить файл"
              >
                <Paperclip size={19} />
              </button>
              <input
                placeholder="Напиши сообщение..."
                value={message}
                onChange={e => setMessage(e.target.value)}
              />
              <button
                type="submit"
                disabled={!message.trim()}
                aria-label="Отправить"
              >
                <Send size={19} />
              </button>
            </form>
          </>
        )}
      </section>
    </main>
  )
}
