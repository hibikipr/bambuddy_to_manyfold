require "yaml"
require "fileutils"

module MetadataSync
  class Store
    APP_INFO_FIELDS = %w[name subtitle].freeze
    VERSION_INFO_FIELDS = %w[description keywords promotional_text marketing_url support_url whats_new].freeze

    def self.load(locale_dir)
      app_info_path = File.join(locale_dir, "app_info.yml")
      version_info_path = File.join(locale_dir, "version_info.yml")

      unless File.exist?(app_info_path) && File.exist?(version_info_path)
        raise "No seeded metadata found in #{locale_dir} — run `bundle exec fastlane metadata_pull` " \
              "for this locale first (ASC_LOCALE=<locale> bundle exec fastlane metadata_pull)."
      end

      {
        app_info: YAML.load_file(app_info_path) || {},
        version_info: YAML.load_file(version_info_path) || {}
      }
    end

    # Writes only the files whose values changed, so a pull that finds the same values leaves the
    # file's formatting alone and the checkout clean. line_width: -1 keeps long values on one line
    # (how Temple and people write them); the default folds them at 80 columns, which rewrapped
    # promotional_text on every pull.
    def self.save(locale_dir, data)
      FileUtils.mkdir_p(locale_dir)
      { "app_info.yml" => data[:app_info], "version_info.yml" => data[:version_info] }.each do |name, values|
        path = File.join(locale_dir, name)
        next if File.exist?(path) && YAML.load_file(path) == values

        File.write(path, values.to_yaml(line_width: -1))
      end
    end
  end
end
