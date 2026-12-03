
import { useEffect, useState } from 'react'
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  type User,
} from 'firebase/auth'
import {
  collection,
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
import { auth, db } from './firebase'

type Profile = {
  uid: string
  username: string
  displayName: string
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
  createdAt?: any
}

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [users, setUsers] = useState<Profile[]>([])
  const [chats, setChats] = useState<Chat[]>([])
  const [messages, setMessages] = useState<Message[]>([])
  const [activeChat, setActiveChat] = useState<Chat | null>(null)
  const [message, setMessage] = useState('')
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const filteredUsers = users.filter(profile => {
    const value = search.trim().toLowerCase().replace(/^@/, '')
    return (
      profile.username?.toLowerCase().includes(value) ||
      profile.displayName?.toLowerCase().includes(value)
    )
  })

  useEffect(() => {
    return onAuthStateChanged(auth, async currentUser => {
      setUser(currentUser)
      setActiveChat(null)

      if (currentUser) {
        const defaultName = `user_${currentUser.uid.slice(0, 8)}`
        setUsername(defaultName)

        try {
          const ref = doc(db, 'users', currentUser.uid)
          const snapshot = await getDoc(ref)

          if (snapshot.exists()) {
            setUsername(snapshot.data().username || defaultName)
          } else {
            await setDoc(ref, {
              uid: currentUser.uid,
              username: defaultName,
              displayName: defaultName,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          }
        } catch (e: any) {
          setError(e.message)
        }
      } else {
        setUsername('')
        setUsers([])
        setChats([])
        setMessages([])
      }
    })
  }, [])

  useEffect(() => {
    if (!user) return

    return onSnapshot(
      collection(db, 'users'),
      snapshot => {
        setUsers(
          snapshot.docs
            .map(d => d.data() as Profile)
            .filter(profile => profile.uid !== user.uid)
        )
      },
      e => setError(e.message)
    )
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

      if (activeChat) {
        const updated = list.find(c => c.id === activeChat.id)
        if (updated) setActiveChat(updated)
      }
    }, e => setError(e.message))
  }, [user, activeChat?.id])

  useEffect(() => {
    if (!user || !activeChat) {
      setMessages([])
      return
    }

    const q = query(
      collection(db, 'chats', activeChat.id, 'messages'),
      orderBy('createdAt', 'asc')
    )

    return onSnapshot(q, snapshot => {
      setMessages(
        snapshot.docs.map(d => ({
          id: d.id,
          ...d.data(),
        })) as Message[]
      )
    }, e => setError(e.message))
  }, [user, activeChat?.id])

  async function register() {
    if (!email || !password) return setError('Заполни все поля')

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
    if (!email || !password) return setError('Заполни все поля')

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

      setActiveChat({
        id: chatId,
        participants,
      })
    } catch (e: any) {
      setError(e.message)
    }
  }

  async function sendMessage() {
    if (!user || !activeChat || !message.trim()) return

    const text = message.trim()
    setMessage('')

    try {
      const chatRef = doc(db, 'chats', activeChat.id)

      await addDoc(
        collection(db, 'chats', activeChat.id, 'messages'),
        {
          senderId: user.uid,
          text,
          createdAt: serverTimestamp(),
        }
      )

      await updateDoc(chatRef, {
        lastMessage: text,
        lastMessageAt: serverTimestamp(),
        lastSenderId: user.uid,
      })
    } catch (e: any) {
      setError(e.message)
      setMessage(text)
    }
  }

  if (!user) {
    return (
      <main className="auth-page">
        <div className="auth-card">
          <h1>Messenger</h1>
          <p>Общайся с друзьями</p>

          <input
            placeholder="Email"
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
          />

          <input
            placeholder="Пароль"
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
          />

          {error && <div className="error">{error}</div>}

          <button onClick={login} disabled={loading}>
            Войти
          </button>

          <button
            className="secondary"
            onClick={register}
            disabled={loading}
          >
            Зарегистрироваться
          </button>
        </div>
      </main>
    )
  }

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <h2>Messenger</h2>
          <small>@{username}</small>
        </div>

        <button className="logout" onClick={() => signOut(auth)}>
          Выйти
        </button>
      </header>

      {error && <div className="error">{error}</div>}

      <div className="layout">
        <aside className="sidebar">
          <h3>Мои чаты</h3>

          {chats.length === 0 && (
            <p className="empty">У тебя пока нет чатов</p>
          )}

          {chats.map(chat => {
            const otherUid = chat.participants.find(id => id !== user.uid)
            const profile = users.find(u => u.uid === otherUid)

            return (
              <button
                className={`chat-item ${activeChat?.id === chat.id ? 'selected' : ''}`}
                key={chat.id}
                onClick={() => setActiveChat(chat)}
              >
                <b>{profile?.username || 'Пользователь'}</b>
                <small>{chat.lastMessage || 'Начните общение'}</small>
              </button>
            )
          })}

          <h3>Поиск пользователей</h3>

          <input
            type="search"
            placeholder="🔎 Имя или @username"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />

          {filteredUsers.length === 0 && (
            <p className="empty">
              {search.trim()
                ? 'Пользователи не найдены'
                : 'Пока никого нет. Зарегистрируй второй аккаунт.'}
            </p>
          )}

          {filteredUsers.map(profile => (
            <button
              className="chat-item"
              key={profile.uid}
              onClick={() => openChat(profile)}
            >
              <b>@{profile.username}</b>
              <small>{profile.displayName}</small>
              <small>Начать переписку</small>
            </button>
          ))}
        </aside>

        <section className="chat">
          {!activeChat ? (
            <div className="welcome">
              <h2>Добро пожаловать!</h2>
              <p>Найди пользователя и начни общение.</p>
            </div>
          ) : (
            <>
              <div className="chat-header">
                <button onClick={() => setActiveChat(null)}>←</button>
                <b>
                  @{users.find(
                    u =>
                      activeChat.participants.includes(u.uid) &&
                      u.uid !== user.uid
                  )?.username || 'Чат'}
                </b>
              </div>

              <div className="messages">
                {messages.map(msg => (
                  <div
                    key={msg.id}
                    className={`message ${msg.senderId === user.uid ? 'mine' : 'theirs'}`}
                  >
                    {msg.text}
                  </div>
                ))}
              </div>

              <form
                className="send-box"
                onSubmit={e => {
                  e.preventDefault()
                  sendMessage()
                }}
              >
                <input
                  placeholder="Напиши сообщение..."
                  value={message}
                  onChange={e => setMessage(e.target.value)}
                />
                <button type="submit">➤</button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
