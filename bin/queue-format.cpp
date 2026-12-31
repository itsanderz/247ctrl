// The legacy writer emitted one exact LF-terminated FFmpeg concat entry per clip.
// Expose one fixed input buffer to Node. No heap, filesystem or host imports.
namespace {
constexpr char pattern[] = "file 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx.mp4'\n";
constexpr unsigned width = sizeof(pattern) - 1;
static_assert(width == 48);
char buffer[1024 * width];

// Read arbitrary file bytes as unsigned indices. Only lowercase hex is valid.
struct HexTable {
    bool allowed[256]{};
    constexpr HexTable() {
        for (unsigned c = '0'; c <= '9'; ++c) allowed[c] = true;
        for (unsigned c = 'a'; c <= 'f'; ++c) allowed[c] = true;
    }
};
constexpr HexTable hex;
}

extern "C" char* input() { return buffer; }
extern "C" unsigned capacity() { return sizeof(buffer); }

extern "C" bool valid(unsigned bytes) {
    if (bytes == 0 || bytes > sizeof(buffer) || bytes % width != 0) return false;
    for (unsigned start = 0; start < bytes; start += width) {
        // Resolve the pattern at compile time and branch once per record.
        bool match = true;
        #pragma clang loop unroll(full)
        for (unsigned i = 0; i < width; ++i) {
            const unsigned char c = buffer[start + i];
            switch (pattern[i]) {
                case 'x': match &= hex.allowed[c]; break;
                case 'y': match &= c == '8' || c == '9' || c == 'a' || c == 'b'; break;
                default: match &= c == pattern[i];
            }
        }
        if (!match) return false;
    }
    return true;
}
