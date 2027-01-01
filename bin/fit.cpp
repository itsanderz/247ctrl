// Multiple-choice subset sum. A bit represents one reachable duration.
// Read only from the last completed family so two edits never play together.
namespace {
using Word = unsigned;
constexpr unsigned limit = 86400;
constexpr unsigned words = limit / 32 + 1;
Word previous[words], next[words];
struct Change { unsigned index; Word bits; };
Change discovered[words];
unsigned budget, best, pending;
}

extern "C" unsigned capacity() { return limit; }
extern "C" Change* changes() { return discovered; }

extern "C" void reset(unsigned ticks) {
    budget = ticks <= limit ? ticks : 0;
    best = pending = 0;
    for (unsigned i = 0; i <= budget / 32; ++i) previous[i] = next[i] = 0;
    previous[0] = next[0] = 1;
}

// Return only the newly reached bits. The caller records a single immutable
// predecessor per tick, avoiding a full candidates-by-duration table.
extern "C" unsigned offer(unsigned ticks) {
    if (!ticks || ticks > budget) return 0;
    unsigned count = 0;
    const unsigned offset = ticks / 32, shift = ticks % 32;
    const unsigned end = (best + ticks < budget ? best + ticks : budget) / 32;
    for (unsigned i = offset; i <= end; ++i) {
        Word bits = previous[i - offset] << shift;
        if (shift && i > offset) bits |= previous[i - offset - 1] >> (32 - shift);
        if (i == budget / 32) bits &= ~0u >> (31 - budget % 32);
        bits &= ~next[i];
        if (!bits) continue;
        next[i] |= bits;
        discovered[count++] = {i, bits};
        const unsigned highest = 32 * i + 31 - __builtin_clz(bits);
        if (highest > pending) pending = highest;
    }
    return count;
}

extern "C" unsigned commit() {
    best = pending;
    for (unsigned i = 0; i <= best / 32; ++i) previous[i] = next[i];
    return best;
}

// Coarsely rounded ticks can reject two fractional clips which fit together
// exactly. Refine the incumbent in whole microseconds. All values (even a
// full suffix of 200 24-hour clips) are exact integers in a double.
namespace {
constexpr unsigned pool = 200;
struct Clip { double length; unsigned family; };
Clip clips[pool];
unsigned after[pool], path[pool], picked[pool];
double suffix[pool + 1];
}

extern "C" void candidate(unsigned i, double micros, unsigned family) {
    if (i < pool) clips[i] = {micros, family};
}

extern "C" unsigned selection(unsigned i) {
    return i < pool ? picked[i] : pool;
}

extern "C" unsigned improve(unsigned n, double target, double incumbent) {
    if (!n || n > pool || incumbent >= target) return 0;
    suffix[n] = 0;
    for (unsigned i = n; i--;) {
        // Related edits are contiguous. Taking one skips all later edits in
        // the family. For the upper bound, each family contributes at most
        // its longest remaining alternative.
        after[i] = i + 1 < n && clips[i].family == clips[i + 1].family ? after[i + 1] : i + 1;
        const double upper = clips[i].length + suffix[after[i]];
        suffix[i] = upper > suffix[i + 1] ? upper : suffix[i + 1];
    }
    if (suffix[0] <= incumbent) return 0;
    // Check every pair even if the later bounded search would never visit
    // the end of the pool. Early families win ties in a rotating playlist.
    unsigned found = 0;
    for (unsigned i = 0; i < n; ++i) {
        for (unsigned j = after[i]; j < n; ++j) {
            const double sum = clips[i].length + clips[j].length;
            if (sum <= incumbent || sum > target) continue;
            incumbent = sum;
            picked[0] = i;
            picked[1] = j;
            found = 2;
            if (sum == target) return found;
        }
    }
    // Iterative branch and bound. One iteration per attempted inclusion and
    // one per backtrack, at most 2^(n+1) for n options. Exhaust small pools
    // and limit larger ones by work rather than elapsed time for repeatability.
    unsigned steps = n <= 19 ? 1u << 20 : 1u << 17;
    unsigned i = 0, depth = 0;
    double sum = 0;
    while (steps--) {
        if (i == n || sum + suffix[i] <= incumbent) {
            if (!depth) break;
            i = path[--depth];
            sum -= clips[i++].length;
            continue;
        }
        if (sum + clips[i].length > target) {
            ++i;
            continue;
        }
        path[depth++] = i;
        sum += clips[i].length;
        i = after[i];
        if (sum > incumbent) {
            incumbent = sum;
            found = depth;
            for (unsigned j = 0; j < found; ++j) picked[j] = path[j];
            if (sum == target) break;
        }
    }
    return found;
}
