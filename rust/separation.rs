//! Conservative broad phase. The engine resolves one pair at a time and
//! writes back new positions before asking for the next candidate.
#![cfg_attr(target_arch = "wasm32", no_std)]

#[repr(C)]
#[derive(Clone, Copy, Default)]
struct Body {
    x: f64,
    y: f64,
    radius: f64,
}

fn scan(bodies: &[Body], mut i: usize, mut j: usize) -> usize {
    while i < bodies.len() {
        let a = bodies[i];
        while j < bodies.len() {
            let b = bodies[j];
            let min = (a.radius + b.radius) * 0.72;
            if (a.x - b.x).abs() <= min && (a.y - b.y).abs() <= min {
                return i * bodies.len() + j;
            }
            j += 1;
        }
        i += 1;
        j = i + 1;
    }
    0 // Valid pairs always have j > i.
}

#[cfg(target_arch = "wasm32")]
mod wasm {
    use super::*;
    const CAPACITY: usize = 1024;
    static mut BODIES: [Body; CAPACITY] = [Body { x: 0., y: 0., radius: 0. }; CAPACITY];

    #[panic_handler]
    fn panic(_: &core::panic::PanicInfo) -> ! {
        core::arch::wasm32::unreachable()
    }

    #[no_mangle]
    pub extern "C" fn buffer() -> *mut Body {
        (&raw mut BODIES).cast()
    }

    #[no_mangle]
    pub extern "C" fn capacity() -> usize {
        CAPACITY
    }

    #[no_mangle]
    pub extern "C" fn next_pair(count: usize, i: usize, j: usize) -> usize {
        if count > CAPACITY || i >= j {
            return 0;
        }
        // Single-threaded Wasm with no imports. JS only writes between calls.
        let bodies = unsafe { core::slice::from_raw_parts(buffer(), count) };
        scan(bodies, i, j)
    }
}

#[test]
fn preserves_order_after_motion() {
    let mut bodies = [Body { x: 0., y: 0., radius: 0.5 }; 4];
    bodies[1].y = 8.;
    bodies[3].x = 0.73;
    assert_eq!(scan(&bodies, 0, 1), 2);
    bodies[0].x += 0.02;
    assert_eq!(scan(&bodies, 0, 3), 3);
    assert_eq!(scan(&bodies, 0, 4), 0);
    assert_eq!(scan(&[], 0, 1), 0);
}
