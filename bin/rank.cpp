// Streaming top-k for the TV guide. The weakest retained rating sits at
// the root. Original playlist position breaks ties, including across batches.
namespace {
constexpr unsigned batch = 2048;
constexpr unsigned maxSlots = 80;
struct Rating { double average, votes; };
struct Entry { Rating rating; unsigned index; };
Rating scores[batch];
Entry heap[maxSlots];
unsigned order[maxSlots];
unsigned used, limit;

bool better(const Entry& a, const Entry& b) {
    if (a.rating.average != b.rating.average) return a.rating.average > b.rating.average;
    if (a.rating.votes != b.rating.votes) return a.rating.votes > b.rating.votes;
    return a.index < b.index;
}

void sift(unsigned parent, Entry value) {
    for (unsigned child = 2 * parent + 1; child < used; child = 2 * parent + 1) {
        if (child + 1 < used && better(heap[child], heap[child + 1])) ++child;
        if (!better(value, heap[child])) break;
        heap[parent] = heap[child];
        parent = child;
    }
    heap[parent] = value;
}
}

extern "C" Rating* input() { return scores; }
extern "C" unsigned capacity() { return batch; }
extern "C" unsigned* output() { return order; }

extern "C" void reset(unsigned k) {
    used = 0;
    limit = k <= maxSlots ? k : 0;
}

extern "C" void push(unsigned base, unsigned count) {
    if (!limit || count > batch) return;
    for (unsigned i = 0; i < count; ++i) {
        Entry item{scores[i], base + i};
        if (used < limit) {
            heap[used++] = item;
            if (used == limit)
                for (unsigned j = used / 2; j; --j) sift(j - 1, heap[j - 1]);
        } else if (better(item, heap[0])) {
            sift(0, item);
        }
    }
}

extern "C" unsigned finish() {
    if (used != limit) return 0;
    unsigned count = used;
    while (used) {
        order[--used] = heap[0].index;
        if (used) sift(0, heap[used]);
    }
    return count;
}
