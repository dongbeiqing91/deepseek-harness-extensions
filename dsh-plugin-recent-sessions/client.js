/**
 * Recent sessions: a collapsible block of the 10 most recently updated
 * sessions, seated in the sidebar foot (`sidebar.footer.action`), directly
 * below the workspace/session browsing region and above Settings.
 *
 * Rows are derived from the Client session catalog and the Workspace archive
 * set, both of which the slot renderer hands every entry as standard selector
 * hooks (`useSessions`, `useWorkspaces`). Nothing is stored except the user's
 * expand/collapse choice. Rows follow the workspace browser's own visibility
 * rules: subagent children, provisional blank sessions, and archived sessions
 * stay out. The currently open session is marked. Clicking a row opens that
 * session through `ctx.uiWorkspace`.
 */
window.__ModuleLoader__.load({
  id: '@local/recent-sessions',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'recent-sessions'
    /** Rows kept in the block; the request fixes this at ten. */
    const LIMIT = 10
    /** Expand/collapse memory; the block is open until the user folds it. */
    const STORAGE_KEY = 'dsh.recent-sessions.expanded'
    /** Relative labels age out; re-render so "3分钟" does not freeze. */
    const TICK_MS = 30 * 1000

    /** Stand-in when a standard hook is unavailable, so the entry never crashes. */
    const noSnapshot = () => undefined

    const en = {
      title: 'Recent sessions',
      expand: 'Expand recent sessions',
      collapse: 'Collapse recent sessions',
      empty: 'No sessions yet',
      open: 'Open {name}',
      // The workspace list's own wording, so one session reads the same in both.
      'time.now': 'now',
      'time.minutes': '{n}min',
      'time.hours': '{n}h',
      'time.days': '{n}d',
      'time.months': '{n}mo',
      'time.years': '{n}y',
    }
    const zh = {
      title: '最近会话',
      expand: '展开最近会话',
      collapse: '收起最近会话',
      empty: '暂无历史会话',
      open: '打开 {name}',
      'time.now': '刚刚',
      'time.minutes': '{n}分钟',
      'time.hours': '{n}小时',
      'time.days': '{n}天',
      'time.months': '{n}个月',
      'time.years': '{n}年',
    }

    /** Column-relative geometry comes from the sidebar's own custom properties. */
    const CSS = `
.drs-root {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 1px;
  width: 100%;
  min-width: 0;
  padding-bottom: 4px;
}
.drs-header {
  display: flex;
  align-items: center;
  gap: var(--dsh-sidebar-label-gap, 6px);
  width: 100%;
  box-sizing: border-box;
  min-height: 32px;
  margin: 0;
  padding: 5px 8px;
  padding-inline-start: calc(var(--dsh-sidebar-row-padding, 12px) - var(--dsh-sidebar-paint-inset, 3px));
  border: none;
  border-inline: var(--dsh-sidebar-paint-inset, 3px) solid transparent;
  border-radius: var(--dsw-radius-md, 8px);
  background: transparent;
  background-clip: padding-box;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  line-height: 22px;
  text-align: left;
  cursor: pointer;
}
@media (hover: hover) {
  .drs-header:hover {
    background-color: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}
.drs-chevron {
  flex: none;
  transition: transform 150ms var(--ds-ease-in-out, ease);
}
.drs-header[aria-expanded='false'] .drs-chevron {
  transform: rotate(-90deg);
}
.drs-label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drs-count {
  flex: none;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-secondary);
  opacity: 0.8;
}
.drs-body {
  display: flex;
  flex-direction: column;
  min-height: 0;
  max-height: min(38vh, 320px);
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}
/* The author display above would otherwise beat the UA [hidden] rule. */
.drs-body[hidden] {
  display: none;
}
.drs-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.drs-row {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  box-sizing: border-box;
  min-height: 26px;
  margin: 0;
  padding: 3px 8px;
  padding-inline-start: calc(var(--dsh-sidebar-row-padding, 12px) - var(--dsh-sidebar-paint-inset, 3px));
  border: none;
  border-inline: var(--dsh-sidebar-paint-inset, 3px) solid transparent;
  border-radius: var(--dsw-radius-sm, 6px);
  background: transparent;
  background-clip: padding-box;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 18px;
  text-align: left;
  cursor: pointer;
}
@media (hover: hover) {
  .drs-row:hover {
    background-color: var(--dsw-alias-interactive-bg-hover);
  }
}
/* Selection follows the workspace browser: a hover-tint surface plus primary
   ink, not a link-colored title. */
.drs-row[data-active='true'] {
  background-color: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.drs-title {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drs-time {
  flex: none;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-secondary);
}
.drs-empty {
  margin: 0;
  padding: 4px 8px;
  padding-inline-start: calc(var(--dsh-sidebar-row-padding, 12px) - var(--dsh-sidebar-paint-inset, 3px));
  border-inline: var(--dsh-sidebar-paint-inset, 3px) solid transparent;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
`

    function readExpanded() {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY)
        return raw === null ? true : raw !== 'false'
      } catch (_error) {
        return true
      }
    }

    function writeExpanded(expanded) {
      try {
        window.localStorage.setItem(STORAGE_KEY, expanded ? 'true' : 'false')
      } catch (_error) {
        // Private mode or a blocked quota: the block still toggles in place.
      }
    }

    /**
     * The workspace list's relative-time buckets: now, then minutes, hours,
     * days, months, and years, so the same session reads the same in both
     * lists. The unit strings are the ones the host already ships.
     */
    function timeLabel(updatedAt, now, t) {
      if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt) || updatedAt <= 0) return ''
      const diff = Math.max(0, now - updatedAt)
      const minute = 60 * 1000
      const hour = 60 * minute
      const day = 24 * hour
      if (diff < minute) return t('time.now')
      if (diff < hour) return t('time.minutes', { n: Math.floor(diff / minute) })
      if (diff < day) return t('time.hours', { n: Math.floor(diff / hour) })
      if (diff < 30 * day) return t('time.days', { n: Math.floor(diff / day) })
      if (diff < 365 * day) return t('time.months', { n: Math.floor(diff / (30 * day)) })
      return t('time.years', { n: Math.floor(diff / (365 * day)) })
    }

    function ChevronIcon() {
      return h('svg', {
        className: 'drs-chevron', viewBox: '0 0 16 16', width: 12, height: 12, 'aria-hidden': true,
      }, h('path', {
        d: 'M4 6.5 8 10.5 12 6.5', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round',
      }))
    }

    return {
      inject: ['slots', 'locale', 'uiWorkspace'],
      apply(ctx) {
        ctx.effect(() => {
          const disposeEn = ctx.locale.register(NS, 'en', en)
          const disposeZh = ctx.locale.register(NS, 'zh', zh)
          return () => {
            if (typeof disposeEn === 'function') disposeEn()
            if (typeof disposeZh === 'function') disposeZh()
          }
        }, 'recent-sessions: dictionaries')

        // One sheet for the whole block: row hover needs real CSS, and the
        // plugin owns the tag's lifetime.
        ctx.effect(() => {
          const tag = document.createElement('style')
          tag.dataset.plugin = '@local/recent-sessions'
          tag.textContent = CSS
          document.head.appendChild(tag)
          return () => { tag.remove() }
        }, 'recent-sessions: stylesheet')

        const openSession = (sessionId) => {
          try {
            ctx.uiWorkspace.openSession(sessionId)
          } catch (error) {
            console.error('recent-sessions: cannot open session', error)
          }
        }

        /**
         * @param props - owner `wide`, the renderer's `t` seat, and the
         * standard snapshot hooks `useSessions` / `useWorkspaces`.
         */
        function RecentSessions({ wide, t, useSessions, useWorkspaces }) {
          // A missing standard hook must not throw: an uncaught render error
          // would blank the whole slot entry.
          const sessionsHook = typeof useSessions === 'function' ? useSessions : noSnapshot
          const workspacesHook = typeof useWorkspaces === 'function' ? useWorkspaces : noSnapshot
          const list = sessionsHook(snapshot => snapshot)
          const workspaceState = workspacesHook(snapshot => snapshot)
          const [expanded, setExpanded] = React.useState(readExpanded)
          const [now, setNow] = React.useState(() => Date.now())
          const bodyId = React.useId()

          React.useEffect(() => {
            const timer = window.setInterval(() => { setNow(Date.now()) }, TICK_MS)
            return () => { window.clearInterval(timer) }
          }, [])

          const archived = React.useMemo(
            () => new Set(workspaceState === undefined || workspaceState === null
              ? []
              : workspaceState.archivedSessionIds),
            [workspaceState],
          )

          // Both feeds settle independently; rendering from the session catalog
          // before the archive baseline lands would flash archived rows.
          const sessionsReady = list !== undefined && list !== null && list.phase === 'ready'
          const archiveReady = workspaceState === undefined || workspaceState === null
            || workspaceState.phase === 'ready'
          const ready = sessionsReady && archiveReady

          const entries = React.useMemo(() => {
            if (!ready) return []
            const byId = list === undefined || list === null ? {} : list.byId
            const all = []
            for (const summary of Object.values(byId)) {
              if (summary === undefined || summary === null) continue
              // The workspace browser's own visibility rules.
              if (summary.origin === 'subagent') continue
              if (summary.blank === true) continue
              if (archived.has(summary.id)) continue
              all.push(summary)
            }
            all.sort((left, right) => (Number(right.updatedAt) || 0) - (Number(left.updatedAt) || 0))
            return all.slice(0, LIMIT)
          }, [ready, list, archived])

          // The rail cannot show a block.
          if (!wide) return null

          const toggle = () => {
            const next = !expanded
            setExpanded(next)
            writeExpanded(next)
          }

          return h('div', { className: 'drs-root', 'data-recent-sessions': '' },
            h('button', {
              type: 'button',
              className: 'drs-header',
              'aria-expanded': expanded,
              'aria-controls': bodyId,
              'aria-label': expanded ? t('collapse') : t('expand'),
              'data-recent-sessions-header': '',
              onClick: toggle,
            },
            h('span', { className: 'drs-label', 'aria-hidden': true }, t('title')),
            entries.length > 0 && h('span', { className: 'drs-count', 'aria-hidden': true }, String(entries.length)),
            h(ChevronIcon)),
            // Kept mounted while collapsed so the disclosure target exists; the
            // rows are ten cheap buttons.
            h('div', { className: 'drs-body', id: bodyId, hidden: !expanded },
              entries.length > 0
                ? h('ul', { className: 'drs-list' }, entries.map(summary => {
                  const active = (summary.retainedBy === undefined || summary.retainedBy === null
                    ? 0 : Number(summary.retainedBy.mainView) || 0) > 0
                  return h('li', { key: summary.id },
                    h('button', {
                      type: 'button',
                      className: 'drs-row',
                      'data-active': active ? 'true' : undefined,
                      'data-recent-session': summary.id,
                      'aria-current': active ? 'true' : undefined,
                      title: summary.displayTitle,
                      'aria-label': t('open', { name: summary.displayTitle }),
                      onClick: () => { openSession(summary.id) },
                    },
                    h('span', { className: 'drs-title' }, summary.displayTitle),
                    h('span', { className: 'drs-time', 'aria-hidden': true },
                      timeLabel(summary.updatedAt, now, t))))
                }))
                // Nothing arrived yet is not the same as no sessions at all.
                : ready ? h('p', { className: 'drs-empty' }, t('empty')) : null))
        }

        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: 'recent-sessions',
          order: 20,
          locale: NS,
        }, RecentSessions))
      },
    }
  },
})
