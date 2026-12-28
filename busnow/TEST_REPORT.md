# BusNow test report, 23 December 2026

## 1. Requirement analysis
| Requirement | Test cases |
|---|---|
| Splash screen, 3D map, bus icons, your stop | TC14-16, TC18 |
| Nearest bus on the route, with arrival time | TC17, TC22 |
| Student buses nearby | TC19 |
| Timetable | TC20 |
| Live GPS from driver to riders | TC07, TC08, TC11, TC26, TC28 |
| Shared notices and delays | TC09, TC10, TC21, TC27 |
| Staff and driver logins | TC01, TC02, TC04-06, TC13 |
| Privacy and file protection | TC10-12 |
| Works on different screens without errors | TC23-25 |

## 2. Test plan
Scope: server, rider, driver and staff screens, and the demo. Out of scope: real map tiles, road routing, real phones, hosting, load.
Pass rule: every case passes. Risks: no access to the outside map and routing services.

## 3. Test cases
- TC01-13: automated in `tests/api.test.js` (names describe each case).
- TC14-25: demo screens at 390x800, 320x640 (dark) and 1200x800.
- TC26-28: driver, staff and rider screens against the real server.

## 4. Environment
Linux, Node 22, headless Chromium, stand-in map, simulated GPS.

## 5. Execution
| Set | Result |
|---|---|
| Server (TC01-13) | 13 of 13 pass |
| Screens (TC14-25, three sizes) | 36 of 36 pass |
| End to end (TC26-28) | 3 of 3 pass |

Defects found and fixed:
1. Chosen stop was not shown on the map.
2. Tabs were cut off on narrow phones.
3. Map credit was hidden behind the bottom panel.
4. Ending a trip did not sign the driver out.
5. Weak or example driver PINs were accepted.

## 6. Closure
Ready for demonstration. **Not ready for public launch** until these are done:
- [ ] Check the real 3D map and road routes on an internet connection
- [ ] Test on real Android and iPhone devices in a moving vehicle
- [ ] Test over mobile data with patchy signal
- [ ] Test with the expected number of riders
- [ ] Replace sample routes and timetables with the operator's
- [ ] Host with HTTPS and replace the routing demo server
- [ ] Complete and check the POPIA privacy notice
