// Byte-mode QR, level L, versions 1 to 8, fixed mask 0. No heap or host imports.
namespace {
using Byte = unsigned char;
constexpr int maxSide = 49;
Byte payload[192];
Byte modules[maxSide * maxSide];
// Up to one "M99,99h1v1h-1z" per cell, still within the fixed 64 KiB page.
char path[maxSide * maxSide * 14];

struct Field {
    Byte exp[510]{}, log[256]{};
    constexpr Field() {
        unsigned x = 1;
        for (int i = 0; i < 255; ++i) {
            exp[i] = exp[i + 255] = x;
            log[x] = i;
            x <<= 1;
            if (x & 256) x ^= 0x11d;
        }
    }
    constexpr Byte mul(Byte a, Byte b) const {
        return a && b ? exp[log[a] + log[b]] : 0;
    }
};
constexpr Field gf;

// All blocks in these versions are the same size. Generate the Reed-Solomon
// polynomials at compile time, once per version rather than once per block.
struct Spec {
    int data, parity, blocks;
    Byte poly[27]{1};
    constexpr Spec(int d, int ec, int b) : data(d), parity(ec), blocks(b) {
        for (int i = 0; i < ec; ++i)
            for (int j = i + 1; j > 0; --j)
                poly[j] ^= gf.mul(poly[j - 1], gf.exp[i]);
    }
};
constexpr Spec versions[] = {
    {19, 7, 1}, {34, 10, 1}, {55, 15, 1}, {80, 20, 1},
    {108, 26, 1}, {136, 18, 2}, {156, 20, 2}, {194, 24, 2}
};
static_assert(sizeof(payload) + 2 == versions[7].data);

void codewords(int length, const Spec& spec, Byte* out) {
    // Four mode bits, eight length bits, payload, four terminator bits.
    Byte data[194];
    data[0] = 0x40 | (length >> 4);
    int prev = length;
    for (int i = 0; i < length; ++i) {
        data[i + 1] = (prev << 4) | (payload[i] >> 4);
        prev = payload[i];
    }
    data[length + 1] = prev << 4;
    for (int i = length + 2; i < spec.data; ++i)
        data[i] = (i - length) % 2 ? 0x11 : 0xec;

    const int count = spec.data / spec.blocks;
    for (int b = 0; b < spec.blocks; ++b) {
        Byte block[108 + 26]{};
        for (int i = 0; i < count; ++i)
            out[i * spec.blocks + b] = block[i] = data[b * count + i];
        for (int i = 0; i < count; ++i) {
            const Byte factor = block[i];
            if (factor)
                for (int j = 1; j <= spec.parity; ++j)
                    block[i + j] ^= gf.mul(spec.poly[j], factor);
        }
        for (int i = 0; i < spec.parity; ++i)
            out[spec.data + i * spec.blocks + b] = block[count + i];
    }
}

constexpr Byte empty = 2;
void patterns(int n, int version) {
    __builtin_memset(modules, empty, n * n);
    auto put = [n](int r, int c, int bit) { modules[r * n + c] = bit; };
    auto finder = [&](int row, int col) {
        for (int r = -1; r <= 7; ++r) for (int c = -1; c <= 7; ++c) {
            if (row + r < 0 || col + c < 0 || row + r >= n || col + c >= n) continue;
            const bool inside = r >= 0 && r <= 6 && c >= 0 && c <= 6;
            const bool center = r >= 2 && r <= 4 && c >= 2 && c <= 4;
            put(row + r, col + c, inside && (r == 0 || c == 0 || r == 6 || c == 6 || center));
        }
    };
    finder(0, 0);
    finder(0, n - 7);
    finder(n - 7, 0);
    for (int i = 8; i < n - 8; ++i) {
        put(6, i, i % 2 == 0);
        put(i, 6, i % 2 == 0);
    }
    // Match the existing layout: centers on the timing lines are reserved.
    const int centers[] = {n / 2, n - 7};
    const int first = version == 1 ? 2 : version < 7 ? 1 : 0;
    for (int a = first; a < 2; ++a) for (int b = first; b < 2; ++b)
        for (int r = -2; r <= 2; ++r) for (int c = -2; c <= 2; ++c)
            put(centers[a] + r, centers[b] + c,
                r == -2 || r == 2 || c == -2 || c == 2 || (r == 0 && c == 0));

    // Format for level L, mask 0. The two copies skip the timing lines.
    constexpr int format = 0x77c4;
    for (int i = 0; i < 15; ++i) {
        const int bit = (format >> (14 - i)) & 1;
        int pos = i < 8 ? i : 14 - i;
        if (pos >= 6) ++pos;
        if (i < 8) put(8, pos, bit);
        else put(pos, 8, bit);
        if (i < 7) put(n - 1 - i, 8, bit);
        else put(8, n - 15 + i, bit);
    }
    put(n - 8, 8, 1);
    if (version >= 7) {
        int rem = version << 12;
        for (int i = 17; i >= 12; --i)
            if ((rem >> i) & 1) rem ^= 0x1f25 << (i - 12);
        const int bits = (version << 12) | rem;
        for (int i = 0; i < 18; ++i) {
            const int bit = (bits >> i) & 1, r = i / 3, c = n - 11 + i % 3;
            put(r, c, bit);
            put(c, r, bit);
        }
    }
}
}

extern "C" Byte* input() { return payload; }
extern "C" unsigned capacity() { return sizeof(payload); }
extern "C" Byte* output() { return modules; }
extern "C" char* svgPath() { return path; }

extern "C" unsigned encode(unsigned bytes) {
    if (bytes > sizeof(payload)) return 0;
    const int length = bytes;
    int version = 1;
    while (length + 2 > versions[version - 1].data) ++version;
    const int n = 17 + 4 * version;
    patterns(n, version);
    Byte words[(maxSide * maxSide + 7) / 8]{}; // zero remainder bits
    codewords(length, versions[version - 1], words);

    int bit = 0;
    for (int right = n - 1; right >= 1; right -= 2) {
        if (right == 6) --right;
        const bool up = ((n - 1 - right) / 2) % 2 == 0;
        for (int step = 0; step < n; ++step) {
            const int r = up ? n - 1 - step : step;
            for (int c = right; c >= right - 1; --c) {
                Byte& cell = modules[r * n + c];
                if (cell != empty) continue;
                const int value = (words[bit / 8] >> (7 - bit % 8)) & 1;
                cell = value ^ ((r + c) % 2 == 0);
                ++bit;
            }
        }
    }
    return n;
}

// Write one contiguous ASCII string instead of allocating a fragment per dot.
extern "C" unsigned draw(unsigned n, unsigned quiet) {
    if (n > maxSide || quiet > 100 - n) return 0;
    char* next = path;
    auto number = [&](unsigned x) {
        if (x >= 10) *next++ = '0' + x / 10;
        *next++ = '0' + x % 10;
    };
    for (unsigned r = 0; r < n; ++r) for (unsigned c = 0; c < n; ++c) {
        if (!modules[r * n + c]) continue;
        *next++ = 'M';
        number(c + quiet);
        *next++ = ',';
        number(r + quiet);
        __builtin_memcpy(next, "h1v1h-1z", 8);
        next += 8;
    }
    return next - path;
}
