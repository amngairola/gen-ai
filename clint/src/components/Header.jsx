export default function Header({ onToggleSidebar, user, authEnabled, onSignIn, onSignOut }) {
  const profile = user?.user_metadata || {};
  const displayName = profile.full_name || profile.name || user?.email?.split("@")[0] || "Local user";
  const avatarUrl = profile.avatar_url || profile.picture;

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/10 px-4">
      <div className="flex items-center gap-3">
        <button
          onClick={onToggleSidebar}
          className="rounded-lg p-2 text-gray-400 hover:bg-white/10 hover:text-white"
        >
          ☰
        </button>

        <span className="font-medium"> Pragya Chat</span>
        <span className="rounded-md bg-white/10 px-2 py-1 text-xs text-gray-300">
          Demo
        </span>
      </div>

      <div className="flex items-center gap-3">
        {authEnabled && user ? (
          <>
            <div className="flex items-center gap-2" title={user.email || displayName}>
              {avatarUrl ? (
                <img src={avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" />
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-purple-600 text-sm font-semibold">
                  {displayName.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="max-w-36 truncate text-sm text-gray-200">{displayName}</span>
            </div>
            <button
              onClick={onSignOut}
              className="rounded-lg px-3 py-2 text-sm text-gray-300 hover:bg-white/10"
            >
              Sign out
            </button>
          </>
        ) : authEnabled ? (
          <button
            onClick={onSignIn}
            className="rounded-lg bg-white px-3 py-2 text-sm font-medium text-black hover:bg-gray-200"
          >
            Sign in with Google
          </button>
        ) : (
          <span className="rounded-md bg-white/10 px-2 py-1 text-xs text-gray-300">Local mode</span>
        )}
      </div>
    </header>
  );
}
