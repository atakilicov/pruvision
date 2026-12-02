// PRUVISION Physical Master: two-part wall enclosure (front cover + back cover).
//
// Open in OpenSCAD, then Window > Customizer to change the parameters.
// F5 = preview, F6 = render (needed for section_view), File > Export > STL
// for the selected `part`. Units: millimetres. Origin: centre of the box;
// z = 0 is the wall side, z = depth is the front face.
//
// Front, as in the concept:
//   - round display at the upper right on the raised part of the face;
//   - a curved step from the left edge to the bottom edge: the lower-left
//     part of the face sits `step_depth` lower and the rounded raised edge
//     overhangs it, leaving an open light gap; LEDs behind the gap light the
//     lower surface;
//   - the PRUVISION mark at the lower right, cut in three depths like the logo.
// The back cover carries the mark + wordmark, the desk stand the mark on its back
// (shapes from brand/pruvision_brand.scad, made by brand/tools/build_brand.py).
// Inside, everything sits on one perfboard screwed to the front cover; the
// four M2 screws come from the back cover and also clamp the perfboard.
// The ESP32-S3-Zero sits flat on the front of the perfboard, antenna towards the
// room behind the light gap, its USB-C receptacle against the bottom wall behind
// a USB-C shaped opening.
// Desk version: a stand whose two pegs hook into the wall-mount keyholes; the
// device leans back on it, lifted so the USB-C plug fits under it, and the cable
// runs down through the base and out at the back.
// See README.md.

/* [What to show] */
// assembly = both covers with the parts inside; open = front cover off; exploded = pulled apart;
// desk = on the desk stand; front / back = one part; *_print = print orientation;
// fit_test = the display corner only, a quick print to try the display; stand = the desk stand, as printed
part = "assembly"; // [assembly, open, exploded, desk, front, back, front_print, back_print, fit_test, stand]
// Show the display, ESP32, perfboard and LEDs (preview only)
show_components = true;
// Cut through the display to see inside (use F6)
section_view = false;

/* [Box] */
width = 60;            // [50:1:120]
height = 60;           // [50:1:120]
depth = 24;            // [18:0.5:40]
// Corner radius seen from the front
corner_r = 7.5;        // [2:0.5:30]
// Rounding of the front edge (soft edge)
front_edge_r = 3;      // [0:0.25:8]
// Rounding of the back edge
back_edge_r = 1.5;     // [0:0.25:5]
// Depth of the front cover; the seam sits here
front_cover_depth = 12; // [6:0.5:20]
wall = 2.4;            // [1.6:0.1:4]
// Front plate thickness (under the lower, recessed part)
front_t = 2.5;         // [1.6:0.1:4]
back_t = 2.4;          // [1.6:0.1:4]

/* [Curved step and light gap] */
// How much lower the lower-left part of the face is. The raised plate (front_t thick)
// overhangs the step, so the light gap under its edge is step_depth - front_t high.
step_depth = 3.5;      // [2.5:0.1:6]
// The lower part is one smooth curve around the box's lower-left corner, like the logo:
// it leaves the left edge level, sweeps round and meets the bottom edge vertically,
// with no straight part. gap_rx = where it meets the bottom edge (from the left edge),
// gap_ry = where it leaves the left edge (from the bottom edge).
gap_rx = 33;           // [15:0.5:50]
gap_ry = 30;           // [15:0.5:50]
// Fullness: 2 = ellipse, a little more = fuller, softer sweep; 3+ starts to look square
gap_n = 2.2;           // [1.6:0.05:3]
// Rounding of the raised edge above the light gap
lip_round = 1.2;       // [0:0.1:2.4]
// LED centres under the raised edge, next to the gap
led_points = [[-22.5, 3.5], [-15, 2.5], [-9, 1.5], [6.5, -24.5]];

/* [Display (GC9A01 1.28", measure yours)] */
// Centre of the display, relative to the box centre
display_x = 9;         // [-30:0.5:30]
display_y = 9;         // [-30:0.5:30]
// Visible window in the front (active area 32.4 mm; smaller than the glass so the glass rests on it)
window_d = 33.4;       // [30:0.1:40]
// Bevel around the window on the outside
window_bevel = 1;      // [0:0.1:3]
// Round LCD glass of the module (measured 35 mm)
glass_d = 35;          // [30:0.1:40]
// Round PCB (frame) behind the glass (measured 2 mm wider than the glass)
display_pcb_d = 37;    // [30:0.1:45]
// Pin tab below the round PCB (1 mm pin holes)
display_tab_h = 5;     // [0:0.1:15]
display_tab_w = 28;    // [15:0.5:40]
// Glass + backlight + PCB
display_t = 4.2;       // [2:0.1:8]
// Pin header on the back of the tab: pin count, and how far its black plastic stands off the module
display_pins = 8;      // [6:1:9]
display_header_h = 2.5; // [0:0.1:4]
// Front plate (inside) to perfboard top: how high the display sits on the perfboard
display_stack = 8.5;   // [4:0.1:15]

/* [Perfboard] */
// 0.6 mm play on each side inside the box
pcb_w = 54;            // [40:0.5:70]
pcb_h = 54;            // [40:0.5:70]
pcb_t = 1.6;           // [0.8:0.1:2.4]
// Round the perfboard corners when you cut it, or they hit the rounded inside corners
pcb_corner_r = 5;      // [0:0.5:15]

/* [ESP32-S3-Zero] */
// Which side of the perfboard: front points the antenna at the room through the light gap
esp_side = "front";    // [front, back]
esp_x = -11;           // [-35:0.5:35]
esp_w = 18;            // [15:0.1:25]
esp_h = 23.5;          // [18:0.1:30]
esp_t = 1.0;           // [0.6:0.1:2]
// Fitting gap between the ESP's USB end and the wall
esp_gap = 0.2;         // [0:0.05:1]
// USB-C receptacle on the ESP (8.94 x 3.26 mm by the USB-C spec)
usbc_w = 8.94;         // [8:0.01:10]
usbc_h = 3.26;         // [2.5:0.01:4]
// Clearance around the receptacle in the opening
usbc_clear = 0.3;      // [0:0.05:1]
// The bottom wall is thinned to this at the USB-C, so the plug reaches the receptacle
usb_wall = 1.0;        // [0.6:0.1:2.4]

/* [Screws (M2 + heat-set inserts)] */
// Where the screws go: the four corners
boss_points = [[-24, 24], [24, 24], [24, -24], [-24, -24]];
boss_d = 5.4;          // [4:0.1:8]
insert_d = 3.2;        // [2.5:0.05:5] hole for the M2 heat-set insert
insert_depth = 4;      // [3:0.1:8]
screw_d = 2.4;         // [2:0.05:4]
screw_head_d = 4.4;    // [3.5:0.1:8]
screw_head_depth = 2.4; // [1.5:0.1:5]

/* [Button and wall mount] */
// Pin hole for the reset/power button (recessed, pressed with a pen)
button_x = 14;         // [-30:0.5:30]
// Which side of the perfboard the switch sits on (back when the front is full, e.g. the mini box)
button_side = "front"; // [front, back]
button_hole_d = 3;     // [2:0.1:6]
// Button centre off the perfboard face it sits on (right-angle 6 x 6 mm tactile switch)
button_z = 3;          // [1:0.1:8]
// The hole is a vertical slot this much longer up and down, for switches of other heights
button_slack = 1;      // [0:0.1:3]
keyhole_spacing = 30;  // [16:1:60]
keyhole_y = 6;         // [-30:1:30]

/* [Logo] */
// The PRUVISION mark at the front's lower right: tile, fold and floor cut one step deeper each
logo = true;
logo_x = 20.5;         // [-35:0.5:35]
logo_y = -20.5;        // [-35:0.5:35]
logo_size = 8;         // [5:0.5:14]
logo_step = 0.3;       // [0.15:0.05:0.6]
// Mark + wordmark on the back cover, cut into the side on the bed, mirrored to read from behind
back_logo = true;
back_logo_h = 10;      // [6:0.5:12]
back_logo_y = -14;     // [-25:0.5:0]
back_logo_depth = 0.6; // [0.3:0.1:1]
// The mark on the back of the desk stand's upright
stand_logo = true;
stand_logo_size = 14;  // [8:0.5:20]

/* [Desk stand] */
// How far the device leans back on the stand
stand_tilt = 15;       // [0:1:30]
// Height of the device's lowest edge above the desk: room under it for a straight USB-C plug
stand_lift = 28;       // [14:0.5:50]
// Rigid length of the USB-C plug under the device (moulding + strain relief); places the cable slot
usbc_plug_len = 20;    // [8:1:30]
// Upright the device hangs on, hidden behind it
stand_w = 40;          // [36:1:60]
stand_t = 6;           // [4:0.5:10]
// Base on the desk, as wide as the device: thickness, reach in front of and behind the upright
stand_base_t = 7;      // [6:0.5:12]
stand_front = 30;      // [10:1:50]
stand_back = 40;       // [20:1:80]
// The logo's curve joins the upright to the base: how far along the base, how far up the upright
stand_curve_a = 26;    // [5:1:45]
stand_curve_b = 26;    // [5:1:45]
// Slot in the base the cable goes down through (the USB-C plug fits through it), channel under the base
cable_slot_w = 9.5;    // [6:0.5:14]
cable_slot_l = 18;     // [10:1:30]
cable_channel_w = 7;   // [4:0.5:10]
cable_channel_h = 5;   // [3:0.5:8]

/* [Hidden] */
$fn = 72;
LIP_STEPS = 8;
eps = 0.01;
seam_z = depth - front_cover_depth;
raised_in_z = depth - front_t;                    // inside of the plate under the raised part
lower_in_z = depth - step_depth - front_t;        // inside of the plate under the recessed part
pcb_top_z = raised_in_z - display_stack;
pcb_bottom_z = pcb_top_z - pcb_t;
esp_y0 = -height / 2 + usb_wall + esp_gap;        // USB end of the ESP
usb_z = esp_side == "back"                         // receptacle centre
    ? pcb_bottom_z - esp_t - usbc_h / 2
    : pcb_top_z + esp_t + usbc_h / 2;
button_cz = button_side == "back" ? pcb_bottom_z - button_z : pcb_top_z + button_z;
in_w = width - 2 * wall;
in_h = height - 2 * wall;
// Keyholes in the back cover: entry hole, slot the screw slides along, lip it hooks behind.
KEYHOLE_ENTRY_D = 8;
KEYHOLE_SLOT_D = 4;
KEYHOLE_TRAVEL = 6;
keyhole_lip = back_t - 1;
// Desk stand, side view (y, z): su runs up the face the device hangs on, sn out of it.
STAND_EDGE_R = 1.5;
su = [sin(stand_tilt), cos(stand_tilt)];
sn = [-cos(stand_tilt), sin(stand_tilt)];
stand_foot = [0, stand_base_t];                                // where the face meets the base
stand_s_low = (stand_lift - stand_base_t) / cos(stand_tilt);   // along the face to the device's lowest edge
stand_s_top = stand_s_low + height - 8;                        // top of the upright, behind the device
stand_back0 = stand_foot - stand_t * sn;                       // the back face is the face moved back
stand_back_d = stand_back0 + (stand_base_t - stand_back0[1]) / su[1] * su;   // back face meets the base top
plug_root = stand_foot + stand_s_low * su + usb_z * sn;        // USB-C plug leaves the device here
plug_tip = plug_root - usbc_plug_len * su;
cable_slot_y0 = plug_tip[0] - 9;

// The ESP's USB-C receptacle must clear the plate under the lower (recessed) part.
esp_top_z = pcb_top_z + esp_t + usbc_h;
if (esp_side == "front" && esp_top_z > lower_in_z)
    echo(str("WARNING: the ESP32 hits the lower front plate by ", esp_top_z - lower_in_z,
             " mm; raise display_stack or reduce step_depth"));

if (plug_tip[1] < stand_base_t + 3)
    echo("WARNING: the USB-C plug reaches the stand's base; raise stand_lift");
if (cable_slot_y0 < -stand_front + 5)
    echo("WARNING: the cable slot is too close to the front of the stand; raise stand_front");

// The ESP must clear the display's pin header (beside it) and the display PCB (above it).
display_back_z = raised_in_z - display_t;
header_x0 = display_x - display_pins * 2.54 / 2;
esp_x1 = esp_x + esp_w / 2;
if (esp_side == "front" && esp_x1 > header_x0 - 0.5)
    echo(str("WARNING: the ESP32 is ", esp_x1 - header_x0, " mm into the display pin header; move esp_x left"));
if (esp_side == "front" && pcb_top_z + esp_t + 1.2 > display_back_z - 0.5)
    echo(str("WARNING: the ESP32 chips touch the display PCB above them; raise display_stack"));

include <../../brand/pruvision_brand.scad>

// ---------------------------------------------------------------- 2D helpers

module rounded_rect(w, h, r) {
    rr = max(min(r, w / 2 - eps, h / 2 - eps), eps);
    offset(r = rr) square([w - 2 * rr, h - 2 * rr], center = true);
}

module stadium(w, h) {
    hull() for (sx = [-1, 1]) translate([sx * (w - h) / 2, 0]) circle(d = h);
}

// Lower (recessed) part of the face: a quarter superellipse centred on the box's
// lower-left corner, from the left edge (t = 90) to the bottom edge (t = 0).
module lower_2d() {
    big = width + height;
    cx = -width / 2;
    cy = -height / 2;
    curve = [for (i = [96:-1:0]) let(t = 90 * i / 96)
        [cx + gap_rx * pow(cos(t), 2 / gap_n), cy + gap_ry * pow(sin(t), 2 / gap_n)]];
    polygon(concat([[-big, cy + gap_ry]], curve, [[cx + gap_rx, -big], [-big, -big]]));
}

// A point in the lower part, with a margin (for bosses near the edge).
function in_lower(p, margin = 0) =
    pow(max(p[0] + width / 2, 0) / (gap_rx + margin), gap_n)
    + pow(max(p[1] + height / 2, 0) / (gap_ry + margin), gap_n) < 1;

// The mark cut into a face in three steps, like the logo: the tile, then the fold and the
// floor one step deeper, then the floor deepest. Local z = 0 is the face; the cut goes to -z.
module mark_relief(size, step) {
    for (k = [1:3]) translate([0, 0, -k * step]) linear_extrude(k * step + 1)
        if (k == 1) pv_mark("tile", size);
        else if (k == 2) { pv_mark("fold", size); pv_mark("floor", size); }
        else pv_mark("floor", size);
}

// Display module outline seen from the front: round PCB + pin tab.
module display_2d() {
    translate([display_x, display_y]) {
        circle(d = display_pcb_d);
        translate([-display_tab_w / 2, -display_pcb_d / 2 - display_tab_h])
            square([display_tab_w, display_tab_h + display_pcb_d / 2]);
    }
}

// ---------------------------------------------------------------- body

// Rounded slab w x l (plan corners r) from z0 to z1; `top_r` rounds the edge at z1, `bottom_r` the one at z0.
module soft_slab(w, l, r, z0, z1, top_r = 0, bottom_r = 0) {
    hull() {
        for (a = [0:10:90]) {
            if (top_r > 0) {
                inset = top_r * (1 - cos(a));
                translate([0, 0, z1 - top_r + top_r * sin(a) - eps])
                    linear_extrude(eps) rounded_rect(w - 2 * inset, l - 2 * inset, r - inset);
            }
            if (bottom_r > 0) {
                inset = bottom_r * (1 - cos(a));
                translate([0, 0, z0 + bottom_r - bottom_r * sin(a)])
                    linear_extrude(eps) rounded_rect(w - 2 * inset, l - 2 * inset, r - inset);
            }
        }
        if (top_r == 0) translate([0, 0, z1 - eps]) linear_extrude(eps) rounded_rect(w, l, r);
        if (bottom_r == 0) translate([0, 0, z0]) linear_extrude(eps) rounded_rect(w, l, r);
    }
}

// The device's outer shell from z0 to z1.
module body(z0, z1, top_r = 0, bottom_r = 0) {
    soft_slab(width, height, corner_r, z0, z1, top_r, bottom_r);
}

module inner_2d() {
    rounded_rect(in_w, in_h, corner_r - wall);
}

module at_bosses() {
    for (p = boss_points) translate([p[0], p[1], 0]) children();
}

// ---------------------------------------------------------------- front cover

module front_cover() {
    difference() {
        union() {
            difference() {
                body(seam_z, depth, top_r = front_edge_r);
                // Recessed lower-left part of the face.
                translate([0, 0, depth - step_depth]) linear_extrude(step_depth + 1)
                    lower_2d();
                // Inside: the plate follows the step, so it is front_t thick everywhere.
                translate([0, 0, seam_z - eps]) linear_extrude(lower_in_z - seam_z + eps) inner_2d();
                translate([0, 0, lower_in_z - eps]) linear_extrude(raised_in_z - lower_in_z + eps)
                    difference() { inner_2d(); lower_2d(); }
            }
            // Screw bosses from the plate above them down to the perfboard top; under the
            // lower part the plate is lower, so the boss is shorter (else it shows through).
            for (p = boss_points) {
                top = in_lower(p, boss_d / 2) ? lower_in_z : raised_in_z;
                translate([p[0], p[1], pcb_top_z]) cylinder(d = boss_d, h = top - pcb_top_z + eps);
            }
            // Ring that centres the display glass.
            translate([display_x, display_y, raised_in_z - 2])
                difference() {
                    cylinder(d = glass_d + 2.8, h = 2 + eps);
                    translate([0, 0, -eps]) cylinder(d = glass_d + 0.4, h = 2 + 3 * eps);
                }
        }
        // Display window with a small outer bevel.
        translate([display_x, display_y, raised_in_z - 1]) cylinder(d = window_d, h = front_t + 2);
        if (window_bevel > 0)
            translate([display_x, display_y, depth - window_bevel])
                cylinder(d1 = window_d, d2 = window_d + 2 * window_bevel, h = window_bevel + eps);
        // Round the raised edge above the light gap: thin slabs, each grown a little more
        // around the gap shape, approximate a quarter-round of radius lip_round.
        if (lip_round > 0)
            for (k = [0:LIP_STEPS - 1]) {
                z = depth - lip_round + lip_round * sin(90 * k / LIP_STEPS);
                translate([0, 0, z]) linear_extrude(depth + 1 - z)
                    offset(r = lip_round * (1 - cos(90 * (k + 1) / LIP_STEPS))) lower_2d();
            }
        // Room for the display PCB, 0.5 mm around it: a pocket where it reaches under the
        // lower part's plate, a notch where it passes the top-right boss.
        translate([0, 0, display_back_z - 0.3]) linear_extrude(1.6 + 0.6)
            offset(r = 0.5) display_2d();
        // Heat-set insert holes.
        at_bosses() translate([0, 0, pcb_top_z - eps]) cylinder(d = insert_d, h = insert_depth);
        usb_cut();
        button_cut();
        if (logo)
            translate([logo_x, logo_y, depth]) mark_relief(logo_size, logo_step);
    }
}

// USB-C: the wall thinned from inside, then a USB-C shaped opening. Cut from both
// covers, so it works wherever the seam falls.
module usb_cut() {
    translate([esp_x, -height / 2 + usb_wall, usb_z]) rotate([-90, 0, 0])
        linear_extrude(wall) rounded_rect(esp_w + 1.2, usbc_h + 3, 1.5);
    translate([esp_x, -height / 2 - 1, usb_z]) rotate([-90, 0, 0])
        linear_extrude(usb_wall + 2) stadium(usbc_w + 2 * usbc_clear, usbc_h + 2 * usbc_clear);
}

// Button pin hole in the bottom wall: a short vertical slot. Cut from both covers too.
module button_cut() {
    translate([button_x, -height / 2 - 1, button_cz]) rotate([-90, 0, 0])
        linear_extrude(wall + 2) hull() for (dz = [-button_slack, button_slack])
            translate([0, dz]) circle(d = button_hole_d);
}

// ---------------------------------------------------------------- back cover

module back_cover() {
    difference() {
        union() {
            difference() {
                body(0, seam_z, bottom_r = back_edge_r);
                translate([0, 0, back_t]) linear_extrude(seam_z) inner_2d();
            }
            // Bosses that press the perfboard against the front cover bosses.
            at_bosses() cylinder(d = boss_d, h = pcb_bottom_z);
            // Thicker plate around the keyholes for the screw heads (or the stand's pegs).
            for (sx = [-1, 1]) translate([sx * keyhole_spacing / 2, keyhole_y, 0]) cylinder(d = 12, h = back_t + 3);
        }
        at_bosses() {
            translate([0, 0, -1]) cylinder(d = screw_d, h = pcb_bottom_z + 2);
            translate([0, 0, -1]) cylinder(d = screw_head_d, h = screw_head_depth + 1);
        }
        usb_cut();
        button_cut();
        // Mark + wordmark, mirrored so they read from behind.
        if (back_logo)
            translate([0, back_logo_y, -1]) linear_extrude(back_logo_depth + 1) mirror([1, 0]) pv_lockup(back_logo_h);
        // Keyholes: push over a wall screw (or the stand's pegs), slide down.
        for (sx = [-1, 1]) translate([sx * keyhole_spacing / 2, keyhole_y, 0]) {
            translate([0, 0, -1]) cylinder(d = KEYHOLE_ENTRY_D, h = back_t + 2);
            translate([0, 0, -1]) hull() for (dy = [0, KEYHOLE_TRAVEL]) translate([0, dy, 0])
                cylinder(d = KEYHOLE_SLOT_D, h = back_t + 2);
            translate([0, 0, keyhole_lip]) hull() for (dy = [0, KEYHOLE_TRAVEL]) translate([0, dy, 0])
                cylinder(d = KEYHOLE_ENTRY_D + 0.5, h = 4);
        }
    }
}

// ---------------------------------------------------------------- parts inside (preview only)

module components() {
    // Perfboard.
    color("burlywood", 0.9) translate([0, 0, pcb_bottom_z]) linear_extrude(pcb_t)
        difference() {
            rounded_rect(pcb_w, pcb_h, pcb_corner_r);
            for (p = boss_points) translate(p) circle(d = screw_d + 0.4);
        }
    // Display module: round PCB + pin tab, glass in front.
    color("royalblue") translate([0, 0, display_back_z]) linear_extrude(1.6) display_2d();
    translate([display_x, display_y, display_back_z]) {
        color("black") translate([0, 0, 1.6]) cylinder(d = glass_d, h = display_t - 1.6);
        // Pin header in the middle of the tab, pins down to the perfboard.
        translate([0, -display_pcb_d / 2 - display_tab_h / 2, 0]) {
            color("dimgray") translate([0, 0, -display_header_h / 2])
                cube([display_pins * 2.54, 2.54, display_header_h], center = true);
            color("gold") for (k = [0:display_pins - 1])
                translate([(k - (display_pins - 1) / 2) * 2.54, 0, -(display_back_z - pcb_bottom_z)])
                    translate([-0.3, -0.3, 0]) cube([0.6, 0.6, display_back_z - pcb_bottom_z]);
        }
    }
    // ESP32-S3-Zero, flat on the perfboard (either side): USB-C at the bottom wall, antenna end up.
    translate([esp_x, esp_y0 + esp_h / 2, esp_side == "back" ? pcb_bottom_z : pcb_top_z])
        mirror([0, 0, esp_side == "back" ? 1 : 0]) {
        color("darkblue") translate([0, 0, esp_t / 2]) cube([esp_w, esp_h, esp_t], center = true);
        color("silver") translate([0, -esp_h / 2 + 3.6, esp_t + usbc_h / 2])
            rotate([90, 0, 0]) linear_extrude(7.2, center = true) stadium(usbc_w, usbc_h);
        color("white") translate([esp_w / 2 - 3.5, esp_h / 2 - 2.5, esp_t + 0.5]) cube([5, 3, 1], center = true);
    }
    // WS2812B LEDs behind the step.
    for (p = led_points)
        color("orange") translate([p[0], p[1], pcb_top_z + 0.8])
            cube([5, 5, 1.6], center = true);
    // Right-angle tactile switch at the bottom edge, its plunger at the board edge.
    translate([button_x, -pcb_h / 2, button_side == "back" ? pcb_bottom_z : pcb_top_z])
        mirror([0, 0, button_side == "back" ? 1 : 0]) {
        color("black") translate([-3, 1.5, 0]) cube([6, 6, button_z + 1.75]);
        color("red") translate([0, 0, button_z]) rotate([-90, 0, 0]) cylinder(d = 3.5, h = 1.5 + eps);
    }
}

// ---------------------------------------------------------------- desk stand

function rev(v) = [for (i = [len(v) - 1:-1:0]) v[i]];

// The logo's curve filling the corner c between directions e1 and e2: from c + b * e2
// to c + a * e1, tangent to both (the corner need not be square).
function corner_curve(c, e1, e2, a, b, steps = 48) =
    [for (i = [0:steps]) let(t = 90 * i / steps)
        c + a * (1 - pow(cos(t), 2 / gap_n)) * e1 + b * (1 - pow(sin(t), 2 / gap_n)) * e2];

// Places children given in device coordinates on the stand: back face on the stand's
// face, lowest edge stand_lift above the desk, front towards -y.
module on_stand() {
    translate([0, 0, stand_base_t]) rotate([90 - stand_tilt, 0, 0])
        translate([0, stand_s_low + height / 2, 0]) children();
}

// One peg, in device coordinates, as it rests in the keyhole at x = 0: a shank in the
// slot, a head behind the lip. Its undersides slope enough to print without support on
// the leaning upright, and the whole peg passes through the entry hole.
PEG_W = KEYHOLE_SLOT_D / 2 - 0.6;                                   // shank half-width
PEG_TOP = keyhole_y + KEYHOLE_TRAVEL + sqrt(pow(KEYHOLE_SLOT_D / 2, 2) - PEG_W * PEG_W);
PEG_HEAD_Z = keyhole_lip + 0.4;
PEG_TIP_Z = PEG_HEAD_Z + 1.8;
PEG_HEAD_W = KEYHOLE_ENTRY_D / 2 - 0.8;                             // head half-width

module stand_peg() {
    stand_peg_shank();
    stand_peg_head();
}

module stand_peg_shank() {
    rotate([90, 0, 90]) linear_extrude(2 * PEG_W, center = true)
        polygon([[PEG_TOP, -1], [PEG_TOP, PEG_TIP_Z], [PEG_TOP - 2.6, PEG_TIP_Z],
                 [PEG_TOP - 2.6 - 0.6 * (PEG_TIP_Z + 1), -1]]);
}

module stand_peg_head() {
    translate([0, 0, PEG_HEAD_Z]) linear_extrude(PEG_TIP_Z - PEG_HEAD_Z)
        polygon([[-PEG_HEAD_W, PEG_TOP], [PEG_HEAD_W, PEG_TOP], [PEG_HEAD_W, PEG_TOP - 1],
                 [PEG_W, PEG_TOP - 1 - (PEG_HEAD_W - PEG_W)], [-PEG_W, PEG_TOP - 1 - (PEG_HEAD_W - PEG_W)],
                 [-PEG_HEAD_W, PEG_TOP - 1]]);
}

// Side view (y, z) of the upright: the face, a round top hidden behind the device, the
// back joined to the base by the logo's curve, a small curve in front.
module stand_upright_2d() {
    rt = stand_t / 2;
    top_c = stand_foot + stand_s_top * su - rt * sn;
    d = stand_back_d;
    deep = stand_base_t - 3;                                // into the base, so the rounded joint stays solid
    polygon(concat(
        [[-4, deep]],
        rev(corner_curve(stand_foot, [-1, 0], su, 4, 4)),
        [for (i = [0:24]) let(p = 180 * i / 24) top_c + rt * (cos(p) * sn + sin(p) * su)],
        corner_curve(d, [1, 0], su, stand_curve_a, stand_curve_b),
        [[d[0] + stand_curve_a, deep]]));
}

// Children drawn on a face (x, y on it, z out of it) placed on the back of the upright,
// halfway up its straight part; x runs right as seen from behind.
module on_stand_back() {
    s0 = norm(stand_back_d - stand_back0) + stand_curve_b;          // straight part starts here
    p = stand_back0 + (s0 + stand_s_top) / 2 * su;
    multmatrix([[-1, 0, 0, 0], [0, su[0], -sn[0], p[0]], [0, su[1], -sn[1], p[1]], [0, 0, 0, 1]]) children();
}

// Children (a 2D side view) extruded over [-w/2, w/2], the side edges rounded with radius r.
module rounded_extrude(w, r, steps = 6) {
    translate([0, 0, -(w / 2 - r)]) linear_extrude(w - 2 * r) children();
    for (k = [0:steps - 1]) {
        e0 = r * (1 - cos(90 * k / steps));
        e1 = r * (1 - cos(90 * (k + 1) / steps));
        inset = r * (1 - sin(90 * (k + 0.5) / steps));
        for (z0 = [w / 2 - e1, -w / 2 + e0]) translate([0, 0, z0 - eps])
            linear_extrude(e1 - e0 + 2 * eps) offset(delta = -inset) children();
    }
}

module stand() {
    difference() {
        union() {
            // Base, as wide as the device, with its rounded corners.
            translate([0, (stand_back - stand_front) / 2, 0])
                soft_slab(width, stand_front + stand_back, corner_r, 0, stand_base_t, top_r = 2.5, bottom_r = 0.6);
            rotate([90, 0, 90]) rounded_extrude(stand_w, STAND_EDGE_R) stand_upright_2d();
            on_stand() for (sx = [-1, 1]) translate([sx * keyhole_spacing / 2, 0, 0]) stand_peg();
        }
        // The cable drops from the plug through this slot, then runs back under the base.
        translate([esp_x, cable_slot_y0, -1]) linear_extrude(stand_base_t + 2) hull()
            for (dy = [cable_slot_w / 2, cable_slot_l - cable_slot_w / 2]) translate([0, dy]) circle(d = cable_slot_w);
        if (stand_logo) on_stand_back() mark_relief(stand_logo_size, logo_step);
        translate([esp_x, stand_back + 1, 0]) rotate([90, 0, 0])
            linear_extrude(stand_back + 1 - cable_slot_y0 - cable_slot_w / 2) hull() {
                translate([-cable_channel_w / 2, -1]) square([cable_channel_w, 1]);
                translate([0, cable_channel_h - cable_channel_w / 2]) circle(d = cable_channel_w);
            }
    }
}

// ---------------------------------------------------------------- output

// Cuts away the half y > display_y, one child at a time so colours stay.
module section() {
    if (section_view)
        for (i = [0:$children - 1])
            difference() { children(i); translate([-200, display_y, -1]) cube([400, 400, 200]); }
    else children();
}

if (part == "assembly") section() {
    color("WhiteSmoke") front_cover();
    color("Gainsboro") back_cover();
    if (show_components) components();
} else if (part == "open") {
    color("Gainsboro") back_cover();
    if (show_components) components();
} else if (part == "exploded") {
    color("WhiteSmoke") translate([0, 0, 25]) front_cover();
    color("Gainsboro") back_cover();
    if (show_components) translate([0, 0, 12]) components();
} else if (part == "desk") {
    color("WhiteSmoke") stand();
    on_stand() {
        color("WhiteSmoke") front_cover();
        color("Gainsboro") back_cover();
        if (show_components) components();
    }
} else if (part == "front") {
    front_cover();
} else if (part == "back") {
    back_cover();
} else if (part == "front_print") {
    // Face up, seam on the bed: the stepped face and the light gap need no support
    // on the visible side; the plate over the cavity needs supports inside.
    translate([0, 0, -seam_z]) front_cover();
} else if (part == "back_print") {
    back_cover();
} else if (part == "fit_test") {
    // The window, the glass ring and the plate around them, face down so it needs no
    // support: print it first and press the display in before printing the whole cover.
    translate([0, 0, depth]) rotate([180, 0, 0]) intersection() {
        front_cover();
        translate([display_x, display_y, depth - front_t - 3.5]) cylinder(d = display_pcb_d + 8, h = front_t + 4.5);
    }
} else if (part == "stand") {
    // As it stands: base on the bed, no support needed.
    stand();
}
