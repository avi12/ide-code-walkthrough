//! The speakers, headphones and screens sound can be heard on, by the names the system gives them.

use cpal::traits::{DeviceTrait, HostTrait};
use cpal::{Device, Error, ErrorKind};

fn name_of(device: &Device) -> Option<String> {
    let description = device.description().ok()?;
    Some(description.name().to_owned())
}

/// Every name once, in the system's order; a device that does not tell its name is left out.
pub(crate) fn names() -> Result<Vec<String>, Error> {
    let mut names = Vec::new();
    for name in cpal::default_host()
        .output_devices()?
        .filter_map(|device| name_of(&device))
    {
        if !names.contains(&name) {
            names.push(name);
        }
    }
    Ok(names)
}

/// The speakers of that name, or the system's default ones when they are not connected.
pub(crate) fn find(name: Option<&str>) -> Result<Device, Error> {
    let host = cpal::default_host();
    if let Some(name) = name {
        let named = host
            .output_devices()?
            .find(|device| name_of(device).as_deref() == Some(name));
        if let Some(device) = named {
            return Ok(device);
        }
    }
    host.default_output_device()
        .ok_or_else(|| Error::new(ErrorKind::DeviceNotAvailable))
}
