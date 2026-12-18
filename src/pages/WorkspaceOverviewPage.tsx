import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BrandMark, FoodImage, SkipLink } from '../components';
import { APP_DEMO_CONFIG, MEDIA_ASSETS } from '../data';
import { useDocumentTitle } from '../hooks';
import { useAppState } from '../state';
import { formatCurrency, isActiveOrderStatus } from '../utils';

export function WorkspaceOverviewPage() {
  useDocumentTitle('University Canteen Pre-Ordering & Queue System');
  const { loginAsRole, menuItems, orders, settings, stalls } = useAppState();

  const activeOrders = orders.filter((o) => isActiveOrderStatus(o.status)).length;
  const availableItems = menuItems.filter((m) => !m.isArchived && m.manualAvailable && m.stockCount > 0).length;
  const lowStockCount = menuItems.filter((m) => !m.isArchived && m.stockCount > 0 && m.stockCount <= settings.lowStockThreshold).length;
  const totalRevenue = orders
    .filter((o) => o.status !== 'cancelled' && o.status !== 'failed')
    .reduce((sum, o) => sum + o.total, 0);

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <SkipLink />

      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          <BrandMark to="/" />

          <nav aria-label="Role workspaces" className="hidden items-center gap-6 md:flex">
            <Link
              to="/student"
              onClick={() => loginAsRole('student')}
              className="text-sm font-medium text-ink-secondary transition-colors hover:text-ink whitespace-nowrap shrink-0"
            >
              Student
            </Link>
            <Link
              to="/staff"
              onClick={() => loginAsRole('staff')}
              className="text-sm font-medium text-ink-secondary transition-colors hover:text-ink whitespace-nowrap shrink-0"
            >
              Staff
            </Link>
            <Link
              to="/admin"
              onClick={() => loginAsRole('admin')}
              className="text-sm font-medium text-ink-secondary transition-colors hover:text-ink whitespace-nowrap shrink-0"
            >
              Admin
            </Link>
            <Link
              to="/login"
              className="text-sm font-medium text-ink-secondary transition-colors hover:text-ink whitespace-nowrap shrink-0"
            >
              Sign in
            </Link>
          </nav>

          <Link
            to="/student"
            onClick={() => loginAsRole('student')}
            className="inline-flex min-h-10 items-center justify-center rounded-lg bg-action px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-action-hover whitespace-nowrap shrink-0"
          >
            Open Student App
          </Link>
        </div>
      </header>

      <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 lg:py-12">
        <section className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
          <div className="relative flex min-h-[320px] flex-col justify-end overflow-hidden rounded-2xl border border-line bg-charcoal p-6 sm:p-8 lg:col-span-7 lg:min-h-[400px]">
            <FoodImage
              src={MEDIA_ASSETS.heroCanteen}
              alt="Namma Canteen sunlit dining counter with freshly plated South Indian meals, dosa, and filter coffee"
              className="absolute inset-0 h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-charcoal/90 via-charcoal/50 to-charcoal/15" />
            <div className="relative z-10 max-w-xl">
              <p className="text-xs font-medium text-brand-border">
                {APP_DEMO_CONFIG.canteenName} · Frontend demonstration
              </p>
              <h1 className="mt-2 font-display text-3xl font-bold leading-tight text-white sm:text-4xl text-balance">
                Pre-order campus meals and skip the recess queue.
              </h1>
              <p className="mt-2.5 text-sm leading-relaxed text-white/85">
                Explore the connected Student, Staff, and Admin workspaces. Track B covers the core
                demo scope (FR-H01 to FR-H20); Track A modules run as interactive frontend demos
                saved in your browser.
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link
                  to="/student"
                  onClick={() => loginAsRole('student')}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-action px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-action-hover whitespace-nowrap"
                >
                  <span>Enter Student Portal</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  to="/student/queue-forecast"
                  onClick={() => loginAsRole('student')}
                  className="inline-flex min-h-11 items-center rounded-lg border border-white/30 bg-charcoal/60 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-charcoal/80 whitespace-nowrap"
                >
                  Check Queue Forecast
                </Link>
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-2xl border border-line bg-surface p-6 shadow-card lg:col-span-5">
            <div>
              <p className="text-xs font-medium text-ink-muted">Choose a workspace</p>
              <h2 className="mt-1 font-display text-xl font-bold text-ink">Three connected roles</h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                Changes sync immediately across roles in local browser state (no live server).
              </p>

              <div className="mt-5 divide-y divide-line border-t border-line">
                {[
                  {
                    role: 'student' as const,
                    title: 'Student portal',
                    meta: 'Menu, pre-orders, tokens, wallet & ID card',
                    to: '/student',
                  },
                  {
                    role: 'staff' as const,
                    title: 'Staff operations',
                    meta: 'Live queue, prep board, walk-ins, stock & QR check',
                    to: '/staff',
                  },
                  {
                    role: 'admin' as const,
                    title: 'Admin console',
                    meta: 'Menu pricing, stalls, analytics, reports & audit logs',
                    to: '/admin',
                  },
                ].map((item) => (
                  <Link
                    key={item.role}
                    to={item.to}
                    onClick={() => loginAsRole(item.role)}
                    className="group flex items-center justify-between gap-4 py-4 transition-colors"
                  >
                    <div>
                      <p className="font-display text-base font-semibold text-ink group-hover:text-action">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-secondary">{item.meta}</p>
                    </div>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-action"
                      aria-hidden="true"
                    />
                  </Link>
                ))}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-xs">
              <Link to="/login" className="font-medium text-action hover:underline">
                Sign in with demo email
              </Link>
              <Link to="/register" className="text-ink-secondary hover:text-ink hover:underline">
                Register demo student
              </Link>
            </div>
          </div>
        </section>

        <dl className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-xl border border-line bg-surface p-4 shadow-card">
            <dt className="text-xs text-ink-muted">Active demo orders</dt>
            <dd className="mt-1 font-mono text-2xl font-semibold text-ink tabular-nums">{activeOrders}</dd>
          </div>
          <div className="rounded-xl border border-line bg-surface p-4 shadow-card">
            <dt className="text-xs text-ink-muted">Open stalls · available items</dt>
            <dd className="mt-1 font-mono text-2xl font-semibold text-ink tabular-nums">
              {stalls.filter((s) => s.isActive).length} · {availableItems}
            </dd>
          </div>
          <div className="rounded-xl border border-line bg-surface p-4 shadow-card">
            <dt className="text-xs text-ink-muted">Low-stock alerts</dt>
            <dd className="mt-1 font-mono text-2xl font-semibold text-warning tabular-nums">{lowStockCount}</dd>
          </div>
          <div className="rounded-xl border border-line bg-surface p-4 shadow-card">
            <dt className="text-xs text-ink-muted">Demo order value</dt>
            <dd className="mt-1 font-mono text-2xl font-semibold text-success tabular-nums">
              {formatCurrency(totalRevenue)}
            </dd>
          </div>
        </dl>
      </main>

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 text-xs text-ink-muted sm:px-6">
          <p>{APP_DEMO_CONFIG.brandName} · Track B demo &amp; Track A frontend prototype · Seeded PIN: 1234</p>
          <p>No live database, payment gateway, or signed QR verification connected</p>
        </div>
      </footer>
    </div>
  );
}
