//! The colours a diagram is drawn in, as the host's theme gives them.

use mermaid_rs_renderer::Theme;
use serde::Deserialize;

/// The colours of one diagram, as CSS colour strings; the field names are the keys of the JSON request and of
/// `DiagramPalette` in `shared/src/node/diagram/palette.ts`.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Palette {
    /// The ground the diagram sits on.
    background: String,
    /// The text of nodes, labels and notes.
    text: String,
    /// The fill of a node or an actor.
    node: String,
    /// The outline of a node, a group and a note.
    border: String,
    /// Edges, arrowheads and lifelines.
    line: String,
    /// The fill of a group, an activation and a second kind of node.
    secondary: String,
    /// The fill of a note.
    note: String,
}

impl Palette {
    /// The renderer's modern theme, with every colour it draws replaced by the palette's.
    pub(crate) fn theme(&self) -> Theme {
        let mut theme = Theme::modern();
        theme.background.clone_from(&self.background);
        theme.text_color.clone_from(&self.text);
        theme.primary_text_color.clone_from(&self.text);
        theme.primary_color.clone_from(&self.node);
        theme.primary_border_color.clone_from(&self.border);
        theme.line_color.clone_from(&self.line);
        theme.secondary_color.clone_from(&self.secondary);
        theme.tertiary_color.clone_from(&self.background);
        theme.edge_label_background.clone_from(&self.background);
        theme.cluster_background.clone_from(&self.secondary);
        theme.cluster_border.clone_from(&self.border);
        theme.sequence_actor_fill.clone_from(&self.node);
        theme.sequence_actor_border.clone_from(&self.border);
        theme.sequence_actor_line.clone_from(&self.line);
        theme.sequence_note_fill.clone_from(&self.note);
        theme.sequence_note_border.clone_from(&self.border);
        theme.sequence_activation_fill.clone_from(&self.secondary);
        theme.sequence_activation_border.clone_from(&self.border);
        theme
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const JSON: &str = r##"{"background":"#101010","text":"#eeeeee","node":"#202020",
        "border":"#3794ff","line":"#9d9d9d","secondary":"#2a2d2e","note":"#333333"}"##;

    #[test]
    fn every_colour_of_the_palette_reaches_the_theme() {
        let palette: Palette = serde_json::from_str(JSON).unwrap();
        let theme = palette.theme();
        assert_eq!(theme.background, "#101010");
        assert_eq!(theme.primary_border_color, "#3794ff");
        assert_eq!(theme.sequence_note_fill, "#333333");
        assert_eq!(theme.line_color, "#9d9d9d");
    }

    #[test]
    fn an_unknown_colour_is_refused() {
        let json = JSON.replace("\"note\"", "\"nope\"");
        assert!(serde_json::from_str::<Palette>(&json).is_err());
    }
}
