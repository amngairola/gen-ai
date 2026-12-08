import { useState } from "react";
import { ChevronDown, Menu, Sparkles, UserRound, LogOut, BookOpen } from "lucide-react";

export default function Header({
  onToggleSidebar,
  user,
  userName,
  isGuest,
  authEnabled,
  authBusy,
  onUseAsGuest,
  onSignIn,
  onSignOut,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const isSignedInAccount = Boolean(user && !user.is_anonymous);
  const profile = user?.user_metadata || {};
  const avatar = profile.avatar_url || profile.picture;

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button className="icon-button mobile-menu" aria-label="Toggle sidebar" onClick={onToggleSidebar}>
          <Menu size={19} />
        </button>
        <div className="mobile-brand"><span className="brand-mark small">P</span><span>Pragya</span></div>
        <div className="mode-label"><BookOpen size={15} /><span>Pragya AI</span></div>
      </div>

      <div className="topbar-right">
        <span className="language-note"><Sparkles size={14} /> Hindi + English</span>

        {!isSignedInAccount && !isGuest ? (
          <div className="auth-actions">
            <button
              className="guest-mode-button"
              onClick={onUseAsGuest}
              disabled={authBusy}
              title="Start a private guest session on this browser"
            >
              {authBusy ? "Starting guest…" : "Use as Guest"}
            </button>
            {authEnabled && (
              <button
                className="account-button google-login-button"
                onClick={onSignIn}
                title="Sign in with Google to sync and search your chat history"
              >
                <span className="avatar avatar-fallback"><UserRound size={15} /></span>
                <span>Continue with Google</span>
              </button>
            )}
          </div>
        ) : (
          <div className="account-menu-wrap">
            <button
              className={isGuest ? "account-button guest-button" : "account-button"}
              onClick={() => setMenuOpen((open) => !open)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
            >
              {avatar && isSignedInAccount ? (
                <img className="avatar" src={avatar} alt="" />
              ) : (
                <span className="avatar avatar-fallback"><UserRound size={16} /></span>
              )}
              <span>{isGuest ? "Guest" : userName}</span>
              <ChevronDown size={14} />
            </button>
            {menuOpen && (
              <>
                <button className="menu-dismiss" aria-label="Close account menu" onClick={() => setMenuOpen(false)} />
                <div className="account-dropdown" role="menu">
                  <div className="account-summary">
                    <strong>{isGuest ? "Guest mode active" : userName}</strong>
                    <span>{isGuest ? "Temporary session isolated to this browser." : user?.email}</span>
                  </div>
                  {isGuest && authEnabled && (
                    <button role="menuitem" className="dropdown-action" onClick={() => { setMenuOpen(false); onSignIn(); }}>
                      <UserRound size={16} /> Continue with Google
                    </button>
                  )}
                  <button role="menuitem" className="dropdown-action" onClick={() => { setMenuOpen(false); onSignOut(); }}>
                    <LogOut size={16} /> {isGuest ? "Exit Guest mode" : "Sign out"}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
