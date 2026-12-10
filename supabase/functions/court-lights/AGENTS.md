# Court lights rules

- Automatic booking lights are requested by `apply_auto_lights_on_booking`: direct ordinary bookings follow `clubs.lights_integration_enabled`, while imported bookings additionally require `clubs.lights_auto_for_imports` (currently Uitsig only). The every-minute `court-lights-sweep` performs normal switch-on/off, not preloaded Shelly schedules; why: one server-owned controller must decide, without a second lighting authority.
