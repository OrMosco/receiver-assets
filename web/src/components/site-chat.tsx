                      <MessageActions copied={copied === message.id} copy={() => void copy(message)} retry={isLast && !busy ? () => { clearError(); void regenerate(); } : undefined} />
                    )}
                    {!streaming && text.trim() && (
                      <div className="flex items-center gap-1">
                        <IconButton label={copied === message.id ? "הועתק" : "העתקה"} onClick={() => void copy(message)}>
                          {copied === message.id ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
                        </IconButton>
                        {isLast && !busy && (
                          <IconButton label="תשובה חדשה" onClick={() => { clearError(); void regenerate(); }}>
                            <RefreshIcon className="size-4" />
                          </IconButton>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {showLoader && <ChatStatusLine />}
            {failureMessage && (
              <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3">
                <p className="text-body text-warning-text">{failureMessage}</p>
                {failure?.status === 401
                  ? <Link className="text-body text-primary underline" href="/login?next=%2Fchat">התחברות לחשבון</Link>
                  : (
                    <IconButton label="ניסיון חוזר" onClick={() => { clearError(); void regenerate(); }}>
                      <RefreshIcon className="size-4" />
                    </IconButton>
                  )}
              </div>
            )}
            <div ref={end} />
          </div>
          <div className="sticky bottom-0 bg-background pb-3 pt-2">{composer}</div>
        </>
      )}
    </div>
  );
}
