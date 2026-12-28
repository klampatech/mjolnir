typedef unsigned int DWORD;
typedef int BOOL;
typedef void *HANDLE;
typedef unsigned char BYTE;

__declspec(dllimport) char *__stdcall GetCommandLineA(void);
__declspec(dllimport) DWORD __stdcall GetEnvironmentVariableA(const char *name, char *buf, DWORD size);
__declspec(dllimport) BOOL __stdcall CreateProcessA(const char *app, char *cmd, void *pa, void *ta,
    BOOL inherit, DWORD flags, void *env, const char *cwd, void *si, void *pi);
__declspec(dllimport) DWORD __stdcall WaitForSingleObject(HANDLE h, DWORD ms);
__declspec(dllimport) BOOL __stdcall GetExitCodeProcess(HANDLE h, DWORD *code);
__declspec(dllimport) void __stdcall ExitProcess(DWORD code);
__declspec(dllimport) HANDLE __stdcall GetStdHandle(DWORD n);
__declspec(dllimport) BOOL __stdcall WriteFile(HANDLE h, const void *buf, DWORD len, DWORD *written, void *ov);

static void puts_raw(const char *s) {
    DWORD len = 0, w = 0;
    while (s[len]) len++;
    WriteFile(GetStdHandle((DWORD)-11), s, len, &w, 0);
}

static void put_uint(DWORD v) {
    char buf[16];
    int i = 0;
    if (v == 0) { puts_raw("0"); return; }
    while (v > 0 && i < 15) { buf[i++] = (char)('0' + (v % 10)); v /= 10; }
    char out[16];
    int j = 0;
    while (i > 0) out[j++] = buf[--i];
    out[j] = 0;
    puts_raw(out);
}

void entry(void) {
    char target[1024];
    char creds[256];
    static unsigned char si[68];
    static unsigned char pi[16];
    DWORD tlen, clen;
    DWORD code = 0xffffffff;

    tlen = GetEnvironmentVariableA("GBL_TARGET", target, sizeof(target));
    clen = GetEnvironmentVariableA("GBL_CREDS", creds, sizeof(creds));
    if (tlen == 0 || tlen >= sizeof(target)) {
        puts_raw("launcher: missing GBL_TARGET\n");
        ExitProcess(111);
    }
    if (clen >= sizeof(creds)) {
        puts_raw("launcher: GBL_CREDS too long\n");
        ExitProcess(112);
    }
    creds[clen] = 0;
    *(DWORD *)si = 68;
    if (!CreateProcessA(target, creds, 0, 0, 0, 0, 0, 0, si, pi)) {
        puts_raw("launcher: CreateProcessA failed\n");
        ExitProcess(113);
    }
    puts_raw("launcher: spawned pid=");
    put_uint(*(DWORD *)(pi + 8));
    puts_raw(" cmdline_chars=");
    put_uint(clen);
    puts_raw("\n");
    WaitForSingleObject(*(HANDLE *)pi, 0xffffffff);
    GetExitCodeProcess(*(HANDLE *)pi, &code);
    puts_raw("launcher: child exit=");
    put_uint(code);
    puts_raw("\n");
    ExitProcess(code);
}
