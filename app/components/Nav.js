'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLang } from './LangProvider';

export default function Nav() {
  const pathname = usePathname();
  const { lang, setLang, t } = useLang();

  const links = [
    { href: '/', label: t('navManage') },
    { href: '/dashboard', label: t('navDashboard') },
  ];

  return (
    <header className="topbar no-print">
      <div className="topbar-inner">
        <Link href="/" className="brand">
          <span className="brand-emblem">NBTC</span>
          <span className="brand-text">
            <span className="brand-title">{t('brandTitle')}</span>
            <span className="brand-sub">{t('brandSub')}</span>
          </span>
        </Link>
        <div className="topbar-right">
          <nav className="nav-links" aria-label={t('navAria')}>
            {links.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={active ? 'nav-link active' : 'nav-link'}
                  aria-current={active ? 'page' : undefined}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="lang-switch" role="group" aria-label={t('langSwitchAria')}>
            <button
              type="button"
              className={lang === 'th' ? 'lang-btn active' : 'lang-btn'}
              aria-pressed={lang === 'th'}
              onClick={() => setLang('th')}
            >
              TH
            </button>
            <button
              type="button"
              className={lang === 'en' ? 'lang-btn active' : 'lang-btn'}
              aria-pressed={lang === 'en'}
              onClick={() => setLang('en')}
            >
              EN
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
