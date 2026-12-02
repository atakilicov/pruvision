// PRUVISION Physical Master, mini: 48 x 48 mm, the same display, no light gap, wall mount only.
//
// Includes the full model and overrides its parameters (in OpenSCAD the last assignment
// wins and is used everywhere, so the derived values follow). Pick the part with
// `part` below or `-D 'part="back_print"'` on the command line.
//
// 48 mm is the smallest box for the display: its round PCB (37 mm) plus the pin tab
// below it is 42 mm tall, the inside is 48 - 2 x 2.4 = 43.2 mm. With the display in the
// middle there is no room left beside it, so the ESP32-S3-Zero and the button switch
// move to the back of the perfboard (the button hole stays in the bottom wall).

include <pruvision_enclosure.scad>

part = "assembly"; // [assembly, open, exploded, front, back, front_print, back_print, fit_test]

width = 48;
height = 48;
depth = 21;
corner_r = 6;
front_edge_r = 2.5;

// No curved step or light gap: the step's curve shrinks into the box's outer corner.
gap_rx = 0.01;
gap_ry = 0.01;
lip_round = 0;
led_points = [];

display_x = 0;
display_y = 2.5;           // centres the PCB + pin tab (42 mm) in the 43.2 mm inside

pcb_w = 42;
pcb_h = 42;
pcb_corner_r = 3;

esp_side = "back";
esp_x = 0;

// Top screws in the corners; bottom ones up beside the display's pin tab.
boss_points = [[-18, 18], [18, 18], [18.5, -12], [-18.5, -12]];

button_side = "back";
button_x = 12.5;           // between the ESP32 and the lower right screw

keyhole_spacing = 26;
keyhole_y = 6;             // the keyhole lips stay clear of the top screw bosses

logo_x = 16;
logo_y = -16.5;
logo_size = 6;
back_logo_h = 6;           // lockup 30.7 mm wide, clear of the screw heads
back_logo_y = -16;
