import { supabase } from './supabase.js'

const app = document.getElementById('app')
const MAX_LEN = 280

const state = {
  session: null,
  mode: 'login',
}

function escapeHtml(s) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function timeAgo(iso) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000
  if (diff < 60) return `${Math.floor(diff)}秒前`
  if (diff < 3600) return `${Math.floor(diff / 60)}分前`
  if (diff < 86400) return `${Math.floor(diff / 3600)}時間前`
  return new Date(iso).toLocaleDateString('ja-JP')
}

function renderAuth() {
  const isLogin = state.mode === 'login'
  app.innerHTML = `
    <div class="header">つぶやき</div>
    <div class="auth">
      <h1>${isLogin ? 'ログイン' : '新規登録'}</h1>
      ${isLogin ? '' : '<input id="username" type="text" placeholder="ユーザー名" autocomplete="username" />'}
      <input id="email" type="email" placeholder="メールアドレス" autocomplete="email" />
      <input id="password" type="password" placeholder="パスワード（6文字以上）" autocomplete="${isLogin ? 'current-password' : 'new-password'}" />
      <div class="error" id="error"></div>
      <button class="primary" id="submit">${isLogin ? 'ログイン' : '登録する'}</button>
      <button class="switch" id="switch">${isLogin ? 'アカウントをお持ちでない方はこちら' : 'すでに登録済みの方はこちら'}</button>
    </div>
  `

  document.getElementById('switch').addEventListener('click', () => {
    state.mode = isLogin ? 'signup' : 'login'
    renderAuth()
  })

  document.getElementById('submit').addEventListener('click', handleAuth)
  app.querySelectorAll('input').forEach((el) => {
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') handleAuth()
    })
  })
}

async function handleAuth() {
  const errorEl = document.getElementById('error')
  const submitBtn = document.getElementById('submit')
  const email = document.getElementById('email').value.trim()
  const password = document.getElementById('password').value
  const username = document.getElementById('username')?.value.trim()

  errorEl.textContent = ''

  if (!email || !password) {
    errorEl.textContent = 'メールとパスワードを入力してください'
    return
  }
  if (state.mode === 'signup' && !username) {
    errorEl.textContent = 'ユーザー名を入力してください'
    return
  }
  if (password.length < 6) {
    errorEl.textContent = 'パスワードは6文字以上にしてください'
    return
  }

  submitBtn.disabled = true
  try {
    if (state.mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw error
    } else {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { username } },
      })
      if (error) throw error
    }
  } catch (err) {
    errorEl.textContent = err.message ?? '認証に失敗しました'
  } finally {
    submitBtn.disabled = false
  }
}

function renderHome() {
  app.innerHTML = `
    <div class="header">
      <div>ホーム</div>
      <button class="ghost" id="logout">ログアウト</button>
    </div>
    <div class="composer">
      <textarea id="content" placeholder="いまどうしてる？" maxlength="${MAX_LEN}"></textarea>
      <div class="toolbar">
        <div class="count" id="count">0 / ${MAX_LEN}</div>
        <button class="primary" id="post" disabled>投稿する</button>
      </div>
    </div>
    <div class="timeline" id="timeline">
      <div class="empty">読み込み中...</div>
    </div>
  `

  const textarea = document.getElementById('content')
  const countEl = document.getElementById('count')
  const postBtn = document.getElementById('post')

  textarea.addEventListener('input', () => {
    const len = textarea.value.length
    countEl.textContent = `${len} / ${MAX_LEN}`
    countEl.classList.toggle('over', len > MAX_LEN)
    postBtn.disabled = len === 0 || len > MAX_LEN
  })

  postBtn.addEventListener('click', async () => {
    const content = textarea.value.trim()
    if (!content) return
    postBtn.disabled = true
    const { error } = await supabase
      .from('posts')
      .insert({ user_id: state.session.user.id, content })
    if (error) {
      alert('投稿に失敗しました: ' + error.message)
      postBtn.disabled = false
      return
    }
    textarea.value = ''
    countEl.textContent = `0 / ${MAX_LEN}`
    await loadTimeline()
  })

  document.getElementById('logout').addEventListener('click', async () => {
    await supabase.auth.signOut()
  })

  loadTimeline()
}

async function loadTimeline() {
  const timeline = document.getElementById('timeline')
  if (!timeline) return

  const { data: posts, error } = await supabase
    .from('posts')
    .select('id, content, created_at, user_id')
    .order('created_at', { ascending: false })
    .limit(50)

  if (error) {
    timeline.innerHTML = `<div class="empty">読み込みに失敗しました: ${escapeHtml(error.message)}</div>`
    return
  }

  if (!posts || posts.length === 0) {
    timeline.innerHTML = '<div class="empty">まだ投稿がありません。最初のつぶやきを投稿しましょう。</div>'
    return
  }

  const userIds = [...new Set(posts.map((p) => p.user_id))]
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, username')
    .in('id', userIds)
  const nameById = Object.fromEntries((profiles ?? []).map((p) => [p.id, p.username]))

  timeline.innerHTML = posts
    .map((p) => {
      const username = nameById[p.user_id] ?? '名無し'
      return `
        <div class="post">
          <div class="meta">
            <span class="author">${escapeHtml(username)}</span>
            <span class="time">${timeAgo(p.created_at)}</span>
          </div>
          <div class="body">${escapeHtml(p.content)}</div>
        </div>
      `
    })
    .join('')
}

function render() {
  if (state.session) renderHome()
  else renderAuth()
}

async function init() {
  const { data } = await supabase.auth.getSession()
  state.session = data.session
  render()

  supabase.auth.onAuthStateChange((_event, session) => {
    state.session = session
    render()
  })
}

init().catch((err) => {
  app.innerHTML = `<div class="empty">初期化エラー: ${escapeHtml(err.message ?? String(err))}</div>`
})
