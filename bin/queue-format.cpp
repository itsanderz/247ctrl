// The legacy writer emitted one exact LF-terminated FFmpeg concat entry per clip.
// Expose one fixed input buffer to Node. No heap, filesystem or host imports.
namespace {
constexpr char pattern[] = "file 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx.mp4'\n";
constexpr unsigned width = sizeof(pattern) - 1;
static_assert(width == 48);
char buffer[1024 * width];

bool hex(char c) {
    return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f');
}
}

extern "C" char* input() { return buffer; }
extern "C" unsigned capacity() { return sizeof(buffer); }

extern "C" bool valid(unsigned bytes) {
    if (bytes == 0 || bytes > sizeof(buffer) || bytes % width != 0) return false;
    for (unsigned start = 0; start < bytes; start += width) {
        for (unsigned i = 0; i < width; ++i) {
            const char c = buffer[start + i];
            switch (pattern[i]) {
                case 'x': if (!hex(c)) return false; break;
                case 'y': if (!(c == '8' || c == '9' || c == 'a' || c == 'b')) return false; break;
                default: if (c != pattern[i]) return false;
            }
        }
    }
    return true;
}
