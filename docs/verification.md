# Playback verification

Run with Node.js 22+, FFmpeg with libx264, ffprobe and MediaMTX 1.23.0. Use a machine with free local test ports. From the repository root run:

```sh
MEDIAMTX=/absolute/path/to/mediamtx npm test
```

Without MEDIAMTX, the standard suite still checks publisher recovery but skips live source switching. Look for both picture transition messages in the test output.

The recovery test generates 1920×1080 video at 60 fps with solid colors and silent audio. It interrupts a local receiver, checks the second publisher remains independent, then kills and restarts the live input. The receiver checks decoded picture brightness, connection survival and publisher retry count. Times include polling and buffering. The test does not measure audio quality or end-to-end platform availability.

## Local result

A local run passed all seven groups. One receiver recovered in 2.306 seconds. The backup picture appeared after 0.830 seconds and the live picture returned after 4.616 seconds. These are single observations on loopback with synthetic media. They do not establish a production SLA, cloud capacity or cost per user.

For a sustained benchmark, report the commit, server type, bitrate, destinations, run time, receiver-side interruptions, transfer totals and provider charges. Keep operator logs and credentials private.
