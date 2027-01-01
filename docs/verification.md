# Playback verification

## Five local receivers

Run `node scripts/benchmark-playout.mjs --seconds 120` with Node 22+, FFmpeg and ffprobe on the path and a temporary directory that supports hard links. The benchmark creates its own temporary state, binds to loopback and generates a four-second 720p30 test pattern with a 2 Mbps H.264 target and AAC audio. It queues 10,000 entries backed by hard links to copies of that pattern, streams to five local RTMP receivers, adds viewer reactions and ratings and delays dashboard reads by 500 ms.

The JSON report lists CPU as a percentage of one logical core, resident memory in MiB, refresh gaps, and decoded frame and audio rates per receiver. Worker totals use operating system counters on Windows and Linux when available. The checks require healthy publishers, advancing playback, gaps under two seconds, at least 27 fps and 38 audio packets per second per receiver, and less than 128 MiB of peak server memory growth during the sample. Use a longer run to investigate long-term growth. Results describe this local workload only.

The `startup` section measures the time from requesting playback to the completed arm response (`armMs`, five-second request deadline) and to the first decoded video frame on all five receivers (`allFirstFramesMs`). Both timings exclude creation of the temporary library. Repeat the command to test fresh starts.

### Playback under archive load

Run `node scripts/benchmark-playout.mjs --archive --seconds 120` to exercise the same five receivers while repeatedly uploading revised captions and running four simultaneous searches. The temporary library includes 6,000 caption files. The benchmark checks each new match, the removal of the previous match, a common phrase and an absent phrase. It also measures the largest gap between 10 ms server heartbeat samples.

The archive fixture warms the index and worker for 12 seconds. The report separates cold memory, the warm-up peak and memory during the timed run. The 128 MiB growth check applies to the timed run. Total server memory must remain below 512 MiB including warm-up. For comparisons, keep the operating system, filesystem and filesystem thread count the same.

## Recovery suite

Run with Node.js 22+, FFmpeg with libx264, ffprobe and MediaMTX 1.23.0. Use a machine with free local test ports. From the repository root run:

```sh
MEDIAMTX=/absolute/path/to/mediamtx npm test
```

Without MEDIAMTX, the standard suite still checks publisher recovery but skips live source switching. Look for both picture transition messages in the test output.

The recovery test generates 1920×1080 video at 60 fps with solid colors and silent audio. It interrupts a local receiver, checks the second publisher remains independent, then kills and restarts the live input. The receiver checks decoded picture brightness, connection survival and publisher retry count. Times include polling and buffering. The test does not measure audio quality or end-to-end platform availability.

## Windows

The installer checks use Bash from Git for Windows and Python 3 with the `lzma` module. Make sure `git`, `python3`, `ffmpeg` and `ffprobe` are on your PATH. Run the suite from a normal PowerShell session. If Windows denies file symlink creation, the tests use directory junctions.

For the optional live switching checks, set `MEDIAMTX` to your extracted executable for the current session.

```powershell
$env:MEDIAMTX = 'C:\Tools\mediamtx.exe'
npm test
```

## Local checks for 0.9.0

A simulated day with five-second scheduler ticks and mocked Twitch responses exercised 2,880 status checks, three private replay starts and two stops. Workflow tests also cover missing credentials, malformed responses, scheduling gaps, API errors and late responses after disarming. These checks do not measure Twitch latency.

With MediaMTX enabled, the integration test starts a private rehearsal, interrupts a synthetic live source and brings it back. The local relay selected backup after 1.99 seconds and returned to live after 6.53 seconds in one run. A separate publishing test measured 1.00 second to backup and 4.62 seconds to restored video at a local receiver. These results vary with keyframe timing and system load.

## Local checks for 0.8.0

One synthetic 1080p60 channel published to three independent local MediaMTX servers with automatic receiver checks. Two additional FFmpeg encoders ran libx264 veryfast at 1080p60 with two threads each. After clean samples on all three, we killed and restarted each receiver in turn. The other publisher start times stayed unchanged. Each interrupted output reconnected on its first retry.

| Output | Sending resumed | Fresh clean sample |
| --- | ---: | ---: |
| 1 | 2.346 s | 14.845 s |
| 2 | 3.503 s | 15.141 s |
| 3 | 2.403 s | 15.067 s |

Both measurements start at the interruption and include polling overhead. The 86.33-second run produced six samples. A clean sample requires both tracks to advance with no detected freeze, silence or clock drift. It cannot confirm what a platform shows every viewer.

A separate 117.13-second test used three FFmpeg receivers under the same background encoder load. All 12 timed and 12 end-of-clip changes completed. One request with 150 ms left was deferred to the following boundary. Receivers measured 59.92, 59.93 and 59.94 fps with zero publisher retries or decoder errors. State API p95 was 7.95 ms.

The clock test steps through a simulated year in ten-second increments to check frame cadence and 32-bit FLV timestamp rollovers. Real-time endurance, memory usage over days and provider behavior require a separate soak test.

## Local checks for 0.7.0

Three local RTMP receivers decoded one synthetic 1080p60 loop while two additional FFmpeg processes encoded 1080p60 test patterns using libx264 veryfast with two threads each. Across 30.09 seconds, three end-of-clip and three timed switches kept the same publishers with zero retries or decoder errors. Receivers measured 59.81, 60.08 and 59.81 fps. State API p95 was 6.12 ms. Polling observed timed handoffs 18–30 ms after target, including polling overhead. This measures server timing, not end-to-end viewer delay.

Restart tests use an Always on rehearsal. The alert test simulates a rate limit and checks ordered delivery after reopening the queue. Neither test contacts a streaming service.

## Local checks for 0.6.0

One four-second synthetic 1080p60 loop fed three local RTMP receivers. Six end-of-clip switches over 26.71 seconds kept all three publishers connected with zero retries or decoder errors. Receiver rates averaged 59.91 fps. Local API p95 was 2.67 ms. This short test measures handoffs. It cannot establish platform latency or long-run stability.

A requested 1–7 second cut on a two-second keyframe grid produced 2–6 seconds (240 frames). Integration tests compare encoded audio and video packets with the source. Notification checks use mocks.

## Local checks for 0.5.0

One synthetic 1080p60 channel fed three separate FFmpeg RTMP receivers for a 40.45-second measurement window. Six queue changes appended a repeat and restarted the selected playlist at its first keyframe. Publisher processes stayed connected with zero retries. Receivers reported 60.13–60.27 fps over the sampled interval with no decoder or timestamp errors. Server acknowledgement of the active replacement took 128–538 ms, including polling. This measures local switching, not viewer latency. Frame counters are sampled and can round above the input rate.

Separate fault tests switch between black and white clips, reject a damaged candidate, and retry a failed output while a second receiver keeps advancing. Long-file checks used a four-hour low-bitrate recording, a sparse 10.07 GB file for resume and verification, and a metadata-only 100 GB boundary test. These are not full-duration broadcasts or a full 100 GB upload.

## Historical result

The v0.1.0 local run passed all seven groups. One receiver recovered in 2.306 seconds. The backup picture appeared after 0.830 seconds and the live picture returned after 4.616 seconds. These are single observations on loopback with synthetic media. They do not establish a production SLA, cloud capacity or cost per user.

For a sustained benchmark, report the commit, server type, bitrate, destinations, run time, receiver-side interruptions, transfer totals and provider charges. Keep operator logs and credentials private.

## MCP verification

The v0.2.0 suite includes two stdio tests. They verify the four-tool interface, read-only annotations, refusal of writes and tool arguments, rejection of redirects, private data filtering, unavailable dashboards and bandwidth calculations. Playback tests also inspect diagnostics during a private test, destination recovery and source switching.

The v0.3.0 tests cover browser authorization for local and proxied origins, invalid redirects, consent denial, replay protection, persistence and revocation. The installer test unpacks the actual cloud-init bundle, verifies its contents and runs the packaged server against a temporary data directory. These automated tests do not provision a cloud server.

To verify a client manually, run `node mcp.mjs --check` and connect using [the setup guide](guide.md#assistant-diagnostics). Confirm the four tools are available. Start a private test with no live input configured and check that output_status reports local progress. Stop playback from the dashboard and confirm channel_health reports idle.

## Long-run and recovery checks

Test one, three and five destinations with separate receivers. Record frame progression per receiver, decoded audio and video time ranges, process restarts, CPU and peak memory. Include a missing playback path and a stalled destination. Compare SHARED_READER=0 and SHARED_READER=1. During manual playback in shared mode, alternate two visibly different clips. Check decoded picture, timestamps and audio across changes. Reject a damaged candidate and confirm the previous queue and publisher processes survive. Confirm an explicit Stop survives a restart when auto-resume is enabled.

The suite simulates rollover of the FLV millisecond clock, sustained frame-rate warnings and rate recovery. For a release soak use distinct media, multiple playlist boundaries, a slow consumer and enough runtime to include credential renewal. A clock simulation cannot establish continuous operation. An advancing timestamp cannot establish lip sync, non-silence, correct program identity or audience reach.

## Decoded continuity

Run the suite with MEDIAMTX set to cover the complete switch through an RTMP source and a persistent decoding receiver. The generated feed holds a still image while sending valid packets, then resumes motion. The test keeps silent audio throughout to verify that a disabled silence rule does not prevent the return to live.

The offline tests also inject sustained silence, positive and negative audio clock slip, healthy moving frames, a short timing excursion and a failed analyzer. Inspect the reported hold and recovery times. A clean replacement input must clear a hold. For deployment sizing compare the same feed with monitoring off and on, counting all analyzer restarts separately from publisher restarts. Verify processor and memory headroom before enabling rules on every channel.
