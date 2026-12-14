//! Draws Mermaid source as SVG. One JSON request `{ "source", "palette" }` on stdin; the SVG on stdout, or a
//! message on stderr and exit code 1 when the source is not a diagram this renderer draws.

mod palette;

use std::io::{self, Read, Write};
use std::process::ExitCode;

use mermaid_rs_renderer::{render_with_options, RenderOptions};
use palette::Palette;
use serde::Deserialize;

/// What the host asks for.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Request {
    source: String,
    palette: Palette,
}

/// The SVG of the request's diagram, or what went wrong, in words for a log.
fn draw(request: &str) -> Result<String, String> {
    let request: Request =
        serde_json::from_str(request).map_err(|error| format!("bad request: {error}"))?;
    let options = RenderOptions {
        theme: request.palette.theme(),
        ..RenderOptions::default()
    };
    render_with_options(&request.source, options).map_err(|error| error.to_string())
}

fn main() -> ExitCode {
    let mut request = String::new();
    if let Err(error) = io::stdin().read_to_string(&mut request) {
        eprintln!("cannot read the request: {error}");
        return ExitCode::FAILURE;
    }
    match draw(&request) {
        Ok(svg) => match io::stdout().write_all(svg.as_bytes()) {
            Ok(()) => ExitCode::SUCCESS,
            Err(error) => {
                eprintln!("cannot write the picture: {error}");
                ExitCode::FAILURE
            }
        },
        Err(message) => {
            eprintln!("{message}");
            ExitCode::FAILURE
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn request(source: &str) -> String {
        serde_json::json!({
            "source": source,
            "palette": {
                "background": "#101010", "text": "#eeeeee", "node": "#202020",
                "border": "#3794ff", "line": "#9d9d9d", "secondary": "#2a2d2e", "note": "#333333"
            }
        })
        .to_string()
    }

    #[test]
    fn each_kind_the_walkthrough_prompt_asks_for_is_drawn_in_the_palette() {
        let sources = [
            "flowchart TD\n  A[Start] --> B{Is it?}\n  B -->|Yes| C[OK]",
            "sequenceDiagram\n  User->>App: click\n  App-->>User: done",
            "classDiagram\n  class Animal {\n    +String name\n  }\n  Animal <|-- Dog",
            "stateDiagram-v2\n  [*] --> Idle\n  Idle --> [*]",
            "erDiagram\n  CUSTOMER ||--o{ ORDER : places",
        ];
        for source in sources {
            let svg = draw(&request(source)).unwrap();
            assert!(svg.starts_with("<svg"), "{source}");
            assert!(svg.contains("#101010"), "{source}");
            assert!(!svg.contains("foreignObject"), "{source}");
        }
    }

    #[test]
    fn text_that_is_no_diagram_is_an_error_not_a_picture() {
        assert!(draw(&request("this is not mermaid")).is_err());
    }

    #[test]
    fn a_request_that_is_no_json_is_an_error() {
        assert!(draw("{").unwrap_err().starts_with("bad request"));
    }
}
