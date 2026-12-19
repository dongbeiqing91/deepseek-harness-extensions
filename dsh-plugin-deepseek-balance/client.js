/**
 * Always-visible DeepSeek balance reading under the message composer.
 *
 * It reads the signed-in account's wallet through the existing account Remote
 * (`ctx.remote.account.getBalance`), so nothing is stored here and no new
 * credential is introduced. The pill keeps the last successful reading when a
 * later read fails, marks itself stale, and offers a retry through its own
 * click target; it stays hidden only while the account is signed out.
 *
 * Two seats share one reading: the composer dock (a conversation is open) and
 * the hero options row (an empty session before its first prompt). The shell
 * renders exactly one of them at a time.
 */
window.__ModuleLoader__.load({
  id: '@local/deepseek-balance',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'deepseek-balance'
    const REFRESH_MS = 5 * 60 * 1000
    /** A grant change can return `null` for one call; re-read before believing it. */
    const RETRY_MS = 60 * 1000
    /** Focus and visibility both fire on return to the window; keep one request. */
    const MIN_AUTO_GAP_MS = 15 * 1000

    const en = {
      balance: 'Balance',
      recharge: 'recharge',
      bonus: 'bonus',
      updated: 'updated',
      clickToRefresh: 'click to refresh',
      refreshing: 'refreshing…',
      stale: 'showing the last reading',
      unavailable: 'Balance unavailable — click to retry',
    }
    const zh = {
      balance: '余额',
      recharge: '充值',
      bonus: '赠金',
      updated: '更新于',
      clickToRefresh: '点击刷新',
      refreshing: '正在刷新…',
      stale: '显示上次读取的结果',
      unavailable: '暂时无法读取余额，点击重试',
    }

    /** Host release label the Platform client headers report; the browser receives it in the boot graph. */
    function clientVersion() {
      const boot = globalThis.__DSH_BOOT__
      const release = boot === undefined || boot === null ? undefined : boot.release
      const version = release === undefined || release === null ? undefined : release.version
      return typeof version === 'string' && version !== '' ? version : '0.0.0'
    }

    function grouped(value) {
      const units = Math.floor(value * 100) / 100
      const parts = units.toFixed(2).split('.')
      return parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + parts[1]
    }

    /** Platform Web currency formatting: two decimals, sub-cent shown as `<¥0.01`. */
    function formatMoney(amount, currency) {
      const value = Number(amount)
      if (!Number.isFinite(value)) return null
      const symbol = currency === 'USD' ? '$' : '¥'
      if (value === 0) return symbol + '0.00'
      if (value < 0) return '-' + symbol + (value > -0.01 ? '0.01' : grouped(Math.abs(value)))
      if (value < 0.01) return '<' + symbol + '0.01'
      return symbol + grouped(value)
    }

    /** Wallets that carry money; zero rows stay out of the tooltip breakdown. */
    function fundedWallets(list) {
      return (list ?? []).filter((wallet) => Number(wallet.balance) > 0)
    }

    /**
     * One payable balance per currency: the recharge wallet and the granted
     * bonus wallet are added together, because both can pay for inference.
     */
    function walletTotals(recharge, bonus) {
      const totals = new Map()
      for (const wallet of [...(recharge ?? []), ...(bonus ?? [])]) {
        const amount = Number(wallet.balance)
        if (!Number.isFinite(amount)) continue
        totals.set(wallet.currency, (totals.get(wallet.currency) ?? 0) + amount)
      }
      return [...totals].map(([currency, amount]) => ({ currency, amount }))
    }

    function createStore(initial) {
      let value = initial
      const listeners = new Set()
      return {
        get: () => value,
        set: (next) => {
          value = next
          for (const listener of [...listeners]) listener()
        },
        subscribe: (listener) => {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      }
    }

    function useStore(store) {
      const [value, setValue] = React.useState(store.get())
      React.useEffect(() => {
        setValue(store.get())
        return store.subscribe(() => setValue(store.get()))
      }, [store])
      return value
    }

    /** Re-render with the active language when the user switches it. */
    function useLocaleTick(ctx) {
      const [, force] = React.useReducer((count) => count + 1, 0)
      React.useEffect(() => ctx.locale.subscribe(() => force()), [ctx])
    }

    function WalletIcon() {
      return h('svg', {
        viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true,
        style: { flex: 'none' },
      },
      h('rect', {
        x: 1.6, y: 3.4, width: 12.8, height: 9.2, rx: 2.4,
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.2,
      }),
      h('path', { d: 'M1.6 6.4h12.8', stroke: 'currentColor', strokeWidth: 1.2 }),
      h('circle', { cx: 11.2, cy: 9.8, r: 1.05, fill: 'currentColor' }))
    }

    /** Busy mark: a low-contrast ring with one rotating arc, matching the icon box. */
    function SpinnerIcon() {
      return h('svg', {
        viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true,
        style: { flex: 'none' },
      },
      h('circle', {
        cx: 8, cy: 8, r: 5.6, fill: 'none',
        stroke: 'currentColor', strokeOpacity: 0.25, strokeWidth: 1.6,
      }),
      h('path', {
        d: 'M8 2.4a5.6 5.6 0 0 1 5.6 5.6', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round',
      },
      h('animateTransform', {
        attributeName: 'transform', type: 'rotate',
        from: '0 8 8', to: '360 8 8', dur: '0.9s', repeatCount: 'indefinite',
      })))
    }
    return {
      inject: ['slots', 'locale', 'remote', 'remote.account'],
      apply(ctx) {
        ctx.effect(() => {
          const disposeEn = ctx.locale.register(NS, 'en', en)
          const disposeZh = ctx.locale.register(NS, 'zh', zh)
          return () => {
            if (typeof disposeEn === 'function') disposeEn()
            if (typeof disposeZh === 'function') disposeZh()
          }
        }, 'deepseek-balance: dictionaries')

        const t = ctx.locale.bind(NS)
        const store = createStore({ status: 'loading' })
        let generation = 0
        let lastReadAt = 0
        let retryTimer
        /** Consecutive `null` answers: one can mean a grant changed mid-call. */
        let nullAnswers = 0

        const settle = (status, wallets, bonus, at) => {
          store.set({ status, wallets, bonus, at })
        }

        /** Keep whatever was last shown, but mark it as no longer trustworthy. */
        const keepStale = () => {
          const previous = store.get()
          if (previous.wallets === undefined) {
            settle('error', undefined, undefined, undefined)
            return
          }
          settle('stale', previous.wallets, previous.bonus, previous.at)
          if (retryTimer === undefined) {
            retryTimer = window.setTimeout(() => {
              retryTimer = undefined
              void read()
            }, RETRY_MS)
          }
        }

        const read = async () => {
          const current = ++generation
          lastReadAt = Date.now()
          let metadata
          try {
            metadata = {
              version: clientVersion(),
              locale: ctx.locale.getSnapshot().active,
              // Date reports minutes west of UTC; the Platform wants seconds east.
              timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
            }
          } catch (_error) {
            if (current === generation) keepStale()
            return
          }
          let result
          try {
            result = await ctx.remote.account.getBalance(metadata)
          } catch (_error) {
            result = undefined
          }
          if (current !== generation) return
          if (result === undefined || result === null || !result.ok) return keepStale()
          const details = result.value
          if (details === null) {
            // `null` means signed out, or that the grant changed under the call.
            // Believe it only on the second consecutive answer, so a token
            // refresh does not blank a reading that is still valid.
            nullAnswers += 1
            if (store.get().wallets !== undefined && nullAnswers < 2) return keepStale()
            store.set({ status: 'signed-out' })
            return
          }
          nullAnswers = 0
          if (details === undefined || details.status !== 'ready') return keepStale()
          store.set({
            status: 'ready',
            wallets: details.value ?? [],
            bonus: details.bonusWallets ?? [],
            at: Date.now(),
          })
        }

        const autoRead = () => {
          if (Date.now() - lastReadAt < MIN_AUTO_GAP_MS) return
          void read()
        }

        ctx.effect(() => {
          void read()
          const timer = window.setInterval(() => {
            if (document.visibilityState === 'visible') void read()
          }, REFRESH_MS)
          const onVisible = () => {
            if (document.visibilityState === 'visible') autoRead()
          }
          const onFocus = () => autoRead()
          document.addEventListener('visibilitychange', onVisible)
          window.addEventListener('focus', onFocus)
          return () => {
            window.clearInterval(timer)
            if (retryTimer !== undefined) window.clearTimeout(retryTimer)
            retryTimer = undefined
            document.removeEventListener('visibilitychange', onVisible)
            window.removeEventListener('focus', onFocus)
          }
        }, 'deepseek-balance: polling')

        // A sign-in, sign-out, or account-state change re-reads promptly;
        // autoRead's minimum gap keeps a chatty stream from multiplying calls.
        ctx.effect(() => ctx.on('account-ui/change', () => autoRead()), 'deepseek-balance: account changes')

        function BalancePill() {
          useLocaleTick(ctx)
          const snapshot = useStore(store)
          const [hover, setHover] = React.useState(false)
          const [busy, setBusy] = React.useState(false)

          const wallets = snapshot.wallets
          const bonusWallets = snapshot.bonus ?? []

          // Signed out: nothing to say. Still loading the first reading: stay
          // quiet so the dock does not flash a placeholder at every mount.
          if (snapshot.status === 'signed-out') return null
          if (wallets === undefined && snapshot.status === 'loading') return null

          const totals = walletTotals(wallets, bonusWallets)
          const valueText = totals
            .map((total) => formatMoney(total.amount, total.currency))
            .filter((text) => text !== null)
            .join(' / ')
          const readable = valueText !== ''
          const stale = snapshot.status === 'stale' || snapshot.status === 'error'

          const localeId = String(ctx.locale.getSnapshot().active ?? '')
          const clockLocale = localeId.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en-US'
          const at = snapshot.at === undefined ? null : new Date(snapshot.at)
          const time = at === null ? '' : at.toLocaleTimeString(clockLocale, { hour: '2-digit', minute: '2-digit' })

          const money = (list) => fundedWallets(list)
            .map((wallet) => formatMoney(wallet.balance, wallet.currency))
            .filter((text) => text !== null)
            .join(' / ')

          const parts = []
          if (readable) parts.push(t('balance') + ' ' + valueText)
          else parts.push(t('unavailable'))
          // The breakdown repeats what the total already contains; keep it for the
          // tooltip only, and only while the reading is real.
          const rechargeText = money(wallets)
          const bonusText = money(bonusWallets)
          if (readable && rechargeText !== '') parts.push(t('recharge') + ' ' + rechargeText)
          if (readable && bonusText !== '') parts.push(t('bonus') + ' ' + bonusText)
          if (time !== '') parts.push(t('updated') + ' ' + time)
          if (stale && readable) parts.push(t('stale'))
          parts.push(busy ? t('refreshing') : t('clickToRefresh'))
          const title = parts.join(' · ')

          const refresh = () => {
            if (busy) return
            setBusy(true)
            void read().finally(() => setBusy(false))
          }

          const idleColor = hover ? 'var(--dsw-alias-label-secondary)' : 'var(--dsw-alias-label-tertiary)'

          return h('span', {
            style: {
              display: 'inline-flex',
              minWidth: 0,
              fontSize: 'calc(var(--dsh-content-font-size-secondary, 13px) - 1px)',
              lineHeight: 'calc(20px + var(--dsh-content-font-delta-secondary, 0px))',
            },
          },
          h('button', {
            type: 'button',
            title,
            'aria-label': title,
            'aria-busy': busy ? 'true' : undefined,
            onClick: refresh,
            onMouseEnter: () => setHover(true),
            onMouseLeave: () => setHover(false),
            style: {
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              boxSizing: 'border-box',
              maxWidth: '100%',
              padding: '1px 8px',
              border: 'none',
              borderRadius: 'var(--dsw-radius-sm)',
              background: hover ? 'var(--dsw-alias-interactive-bg-hover)' : 'transparent',
              color: idleColor,
              font: 'inherit',
              fontVariantNumeric: 'tabular-nums',
              lineHeight: 'inherit',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
              opacity: stale && readable ? 0.75 : 1,
            },
          },
          busy ? h(SpinnerIcon) : h(WalletIcon),
          h('span', {
            style: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' },
          }, t('balance')),
          // The amount keeps its width; only the label may be cut on a narrow composer.
          h('span', {
            style: { flex: 'none', fontVariantNumeric: 'tabular-nums' },
          }, readable ? valueText : '—')))
        }

        // Conversation: below the composer, beside the shipped statistics pills.
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'deepseek-balance',
          order: 2,
        }, BalancePill))

        // Empty session before the first prompt: the composer dock is not
        // rendered there, so the same reading rides the New Session row.
        ctx.slots.inject('conversation.hero.options', () => ctx.slots.register({
          name: 'conversation.hero.options',
          id: 'deepseek-balance',
          order: 20,
        }, BalancePill))
      },
    }
  },
})
