# Send closed map paths without their repeated endpoint

The Fall River and New Bedford Pages maps transmit one copy of the repeated closing point. The decoder recreates the final point after decoding the coordinate streams, in the original feature and vertex order.

| City | Compact map before | Compact map after | Cold controls at 1.5 Mbps |
| --- | ---: | ---: | ---: |
| Fall River | 308,267 bytes | 282,884 bytes | 4.730 → 4.605 s |
| New Bedford | 219,752 bytes | 200,721 bytes | 3.844 → 3.741 s |
| Boston | 242,617 bytes | 242,617 bytes | 3.889 → 3.889 s |

Transfer sizes use the release packer's gzip settings. The affected city timings are medians of four fresh Chromium profiles per build in baseline–candidate–candidate–baseline order, then reversed. Boston used two profiles per build. Each profile had 50 ms of added latency.

Strict decoded-value comparison matched the previous compact map in all three cities. Serialized fields, records and vertices matched the source maps. The Boston map and game bundle matched byte for byte.

The separate decoder prototype also saved transfer bytes. The final pack keeps the existing coordinate decoder and restores the omitted endpoints after it returns. The [drive clip](drive.webm) shows the candidate's Fall River cockpit and chase view in the rain.
